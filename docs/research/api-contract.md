# nekopeek — OpenCode V2 API contract (research)

- **Server researched:** OpenCode `2.5.1` (shared background service, this machine)
- **Date:** 2026-12-14
- **Client context:** Windows Tauri/Rust widget ("nekopeek") watching/prompting OpenCode.
- **Constraint honoured:** read-only research. No `POST` was executed (prompt/interrupt/reply shapes are from OpenAPI, flagged where so). No secret values are in this document — all example IDs are fabricated.
- **Spec snapshot:** `https://opencode.ai/docs/openapi.json` — OpenAPI `3.1.0`, `info.title="opencode HttpApi"`, `info.version="0.0.1"` (spec version ≠ server version), 173 paths, 617 schemas in the downloaded file (1,111,308 bytes).

## Sources / commands used

| # | Source | Command / URL |
|---|---|---|
| S1 | Live API (read-only GETs via CLI) | `opencode api get /api/session/active`, `opencode api get /api/session`, `opencode api get /api/permission/request`, `opencode api get /api/info` (all exit 0) |
| S2 | OpenAPI spec | `curl.exe -sL -m 30 https://opencode.ai/docs/openapi.json -o C:\Users\rajee\AppData\Local\Temp\opencode\openapi.json`, then parsed locally with Python (`json.load`; asked for PathItems + named schemas below) |
| S3 | Docs page | `webfetch https://opencode.ai/docs/build/api/` (operation + schema index; event-type union) |
| S4 | Live SSE stream (read-only) | `curl.exe -s -i -m 5 -u "opencode:$pw" http://127.0.0.1:28894/api/event` where `$pw` was loaded in-shell from `service.json` and never printed. Exit 28 = `--max-time` timeout (expected for an endless stream) |
| S5 | Auth probe (read-only GETs) | Python `urllib` requests to `GET /api/info` with no-auth / Basic `opencode:pw` / Bearer / empty-user Basic (results in §6); password read from file in-process, never printed |
| S6 | Service discovery | `opencode service status`, `opencode service get`, `opencode service --help`, `opencode api --help`; directory listing of `%USERPROFILE%\.local\state\opencode`, `%USERPROFILE%\.local\share\opencode`, `%USERPROFILE%\.config\opencode`, `%LOCALAPPDATA%\opencode`, `%APPDATA%\opencode`; redacted key/type dump of both `service.json` files (keys showed: password present = yes; value never printed) |
| S7 | Permission per-location check | Direct authenticated `GET /api/permission/request` and `GET /api/permission/request?location[directory]=<D:\mes>` (both `200`, `data:[]`) |

---

## 0. Conventions (apply everywhere)

- **Base URL:** the shared service URL from `service.json` (§6), with host `0.0.0.0` replaced by `127.0.0.1` for dialling.
- **Auth:** HTTP Basic, username `opencode`, password = `password` field of the state `service.json` (§6). Unauthenticated → `401` with body `{"_tag":"UnauthorizedError","message":"Authentication required"}` (`UnauthorizedErrorEncoded`: `{_tag:"UnauthorizedError", message:string}`, both required).
- **Wrappers are inconsistent — decode per-endpoint, don't assume:**
  - Most session/permission endpoints: `{"data": …}` (§1, §2-response, §3-response, §5).
  - `GET /api/info`: bare object, no wrapper: `{version, pid, hostname, urls[], paths{tmp}, capabilities{persistentPty}}` (fields `version,pid,urls,paths` required per `ServerInfo`).
  - `POST …/interrupt`: bare `{"interrupted":bool}` per spec (§7).
  - Errors are tag-encoded objects like `{"_tag":"SessionNotFoundError","message":…}` (per-operation error schemas in OpenAPI).
- **IDs:** `Session.ID` = string matching `^ses`; `Session.Message.ID` matches `^msg_`; `Event.ID` matches `^evt_`. Treat IDs as opaque strings.
- **Times:** numbers (epoch milliseconds), e.g. `1797230282116`. Not ISO strings, not seconds.
- **Optional fields are omitted, not null** (observed live: root sessions omit `parentID`; running sessions omit `outcome`; `time.idle`/`time.viewed` appear only after they happen).
- **Spec vs wire discrepancies found** (trust wire + spec together):
  1. OpenAPI declares `security: []` and has **no** `securitySchemes`, yet the live server returns `401` without Basic auth (§6).
  2. OpenAPI models SSE abstractly as `{id?, event, data}` objects (`x-effect-stream: sse`), but the live wire sends only `data:` lines with the full event JSON inside, and no `event:`/`id:` SSE lines (§4).

---

## 1. `GET /api/session/active` — who's running *right now*

**Live-observed (S1), verbatim shape** (21 entries at sample time):

```json
{"data":{"ses_fabricated00000000000001":{"type":"running"},"ses_fabricated00000000000002":{"type":"running"}}}
```

**Spec** (`operationId: session.active`):

- Response `200`: `{data: {…}}`, **required:** `["data"]`, `additionalProperties:false`.
- `data` is an **object/map, not an array**: keys match pattern `^ses`, values are `SessionActive`.
- `SessionActive`: `{type: enum["running"]}` — `type` required, `additionalProperties:false`. **`"running"` is the only defined value.**
- Operation description (verbatim): *"List the sessions whose agent is running right now in this server process. Sessions missing from the result are idle."*

**Widget rule:** session is running ⟺ its ID is a key in `data`. Absence = idle/not running. Do not expect `"idle"`/`"busy"` values here — that vocabulary (`idle|busy|retry`) exists only in the `session.status` SSE event (§4).

## 2. `GET /api/session` — session list with metadata

**Live-observed (S1):** top level is `SessionsResponse` = `{data:[…], cursor:{previous,next}}` (no `location` wrapper at top level here). Default page = newest 50.

**Query parameters** (all optional, spec `session.list`): `limit` (string; default newest 50), `order` (`asc`|`desc`, default `desc` = newest first), `search` (case-insensitive title substring; `%`/`_` are wildcards), `parentID` (`Session.ID` or the literal string `"null"` for roots only), `archived` (`"true"`|`"false"`), `directory` (exact absolute path), `project` (`Project.ID`), `subpath` (relative path, with `project`), `cursor` (opaque `SessionsCursor` string from a previous `cursor.next`/`previous`; when supplied, other filters are ignored).

**Response** (`SessionsResponse`, required `["data","cursor"]`): `cursor.previous`/`cursor.next` are `string|null`.

**Item** (`Session.Info`): **required** `id, projectID, cost, tokens, time, location`; everything else below is optional (`additionalProperties:false`).

| Field | Type | Notes (live + spec) |
|---|---|---|
| `id` | `Session.ID` (`^ses`) | required |
| `parentID` | `Session.ID` | omitted for root sessions |
| `projectID` | `Project.ID` string | required |
| `agent` | `Agent.ID` string | e.g. `"build"`, `"general"`; optional in schema |
| `model` | `Model.Ref` | `{id:string, providerID:string}` required; `variant?:string` optional |
| `cost` | number | `Money.USD`; observed `0` |
| `tokens` | `TokenUsage.Info` | **required subfields** `input, output, reasoning` (numbers), `cache:{read,write}` (both required numbers) |
| `outcome` | `"succeeded"\|"failed"\|"interrupted"` | omitted while running; present on finished sessions |
| `time` | object | **required** `created, updated`; optional `busy, idle, viewed, archived` — all epoch-ms numbers |
| `title` | string | |
| `location` | `Location.PublicRef` | `{directory: AbsolutePath}` — `directory` required (only field) |
| `fork`, `subpath`, `metadata`, `permissions`, `revert` | objects | in spec, optional; not seen in sampled live items |

**Fabricated example (one item; note omitted optionals):**

```json
{"data":[
  {"id":"ses_fabricated00000000000001","parentID":"ses_fabricated00000000000000",
   "projectID":"proj_fabricated","agent":"general",
   "model":{"id":"some-model-1","providerID":"some-provider","variant":"high"},
   "cost":0,
   "tokens":{"input":12345,"output":678,"reasoning":90,"cache":{"read":456789,"write":0}},
   "time":{"created":1797230282116,"updated":1797232125387,"busy":1797230282808},
   "title":"Example session","location":{"directory":"D:\\example-proj"}}
 ],
 "cursor":{"previous":null,"next":"eyJvcGFxdWUExampleCursor"}}
```

**Widget use:** this is the directory/title/agent/model/token source of truth. Key by `id`; group/filter by `parentID` (subagents point at the spawning session) and display/colour by `location.directory`. Poll or join against §1 for liveness — `time.busy` alone is not a liveness signal (it stays set after finishing; `outcome`/`time.idle` mark completion).

## 3. `POST /api/session/{sessionID}/prompt` — send a message

*Spec-derived (S2); **not executed live** (would start an agent). PathItem `operationId: session.prompt`. There is no top-level `PromptInput` schema in `components/schemas` — the request body is an inline object on the PathItem (`additionalProperties:false`). Prompt-adjacent schema names in the spec: `Prompt.AgentAttachment`, `Prompt.Base64`, `Prompt.FileAttachment`, `Prompt.FileSource`, `Prompt.Mention`, `Prompt.SkillAttachment`, `PromptInput.FileAttachment`, `PromptInput.SkillAttachment`.*

### Request body (verbatim): `required: ["text"]`, `additionalProperties:false`

| Field | Type | Req? | Verbatim spec notes |
|---|---|---|---|
| `text` | `string` | **required** | The message text |
| `id` | `Session.Message.ID` (`^msg_`) \| `null` | optional | *"Sending the same ID again returns the original item instead of adding a second one, so retries are safe. Reusing it in another session or for another kind of item fails with 409."* |
| `files` | `PromptInput.FileAttachment[]` | optional | see sub-schema below |
| `agents` | `Prompt.AgentAttachment[]` | optional | `@-mentions`; *"this records which agent it names and doesn't change the session's own agent"* |
| `skills` | `PromptInput.SkillAttachment[]` | optional | |
| `metadata` | `object` | optional | *"Stored on the message. The model doesn't see it."* |
| `delivery` | `Session.Inbox.Delivery` \| `null` | optional | enum `"steer"\|"queue"`; *"steer delivers before the agent's next model call, even mid-work. queue waits until the agent finishes its current work… Sending defaults to steer."* |
| `resume` | `boolean` \| `null` | optional | *"false adds the message to the inbox without starting the agent; it is delivered the next time the session runs."* |

No `agent`/`model` fields exist on this body (`additionalProperties:false`) — switching those is a different endpoint (`POST /api/session/{sessionID}/agent`, `…/model`; listed S3).

**Sub-schemas (input side):**

- `PromptInput.FileAttachment`: **required** `uri:string` (*"A file: URL on the server (…or `?start=N&end=M` for lines of a text file), a data: URL, or a media: ref from a message. Up to 20 MB."*); optional `source: Prompt.FileSource`, `name:string`, `description:string`, `mention: Prompt.Mention`.
- `Prompt.AgentAttachment`: **required** `name:string`; optional `mention`.
- `PromptInput.SkillAttachment`: **required** `id: Skill.ID`; optional `mention`.
- `Prompt.Mention`: **required** `start:number, end:number, text:string`.
- `Prompt.FileSource`: `{type:"inline"}` or `{type:"uri", uri:string}` (both fields required in the `uri` variant).

**Minimal + fuller fabricated examples:**

```json
{"text":"hello from nekopeek"}
```

```json
{"id":"msg_fabricated0000000001","text":"look at @explore","delivery":"steer",
 "agents":[{"name":"explore","mention":{"start":9,"end":17,"text":"@explore"}}],
 "metadata":{"source":"nekopeek"}}
```

### Response & semantics

- `200`: `{data: Session.Inbox.User}` (wrapper required; `additionalProperties:false`).
  `Session.Inbox.User` required: `id, sessionID, time{created}, type:"user", payload, delivery`.
  `payload` (`Session.Inbox.UserPayload`) required: `text`; optional `files[]` (stored-form `Prompt.FileAttachment`: required `data:Base64, mime, source`), `agents[]`, `skills[]` (stored-form `Prompt.SkillAttachment`: required `id, name`), `metadata`.
- Errors: `400` InvalidRequest, `401` Unauthorized, `404` SessionNotFound|LocationNotFound, `409` Conflict, `502` SkillLoadError.
- Operation description (verbatim): *"Send a user message and start the agent unless resume is false. Returns once the message is queued, not when the agent finishes: wait with `POST /api/experimental/session/:sessionID/wait` or the `session.execution.*` events, then read the reply with `GET /api/session/:sessionID/message`."*

**Widget rule:** treat `200` as *queued*, not *done*. Completion signal = §4 `session.execution.succeeded/failed/interrupted` (or `session.idle`) for that `sessionID`. Generate `id` (`^msg_…`) for safe retries. Default `delivery:"steer"` suits a "nudge the running cat" interaction; use `"queue"` (or omit to get default steer — note default is steer, so set explicitly when queuing matters).

## 4. `GET /api/event` — SSE event stream

**Live-observed wire format (S4, `curl.exe -m 5`, read-only):**

- Response headers include `content-type: text/event-stream`, `cache-control: no-cache, no-transform`.
- **Only two line kinds were emitted:** blank-line-terminated `data: <single-line JSON>` records and `: heartbeat` comment lines. **No `event:` or `id:` SSE lines were observed** (see discrepancy #2, §0) — parse the JSON inside `data:`; key dispatch off its `type` field, never off an SSE event name; ignore lines starting with `:`.
- First record on connect is `server.connected`; then `: heartbeat`, then live events as they occur.

**Envelope** (the JSON inside `data:` — a `V2Event`; spec-abstract `V2EventEncoded` is "application/json" content of `V2Event`):

| Field | Presence | Notes |
|---|---|---|
| `id` | always (spec-required) | `Event.ID`, `^evt_…` |
| `type` | always (spec-required) | e.g. `"session.execution.started"`, `"server.connected"` |
| `data` | always (spec-required) | event-specific object; **`sessionID` lives at `data.sessionID`, not top level** |
| `created` | usual, **absent on `server.connected`** (observed) | epoch-ms number |
| `location` | usual | `Location.Ref`: `{directory}` required, `workspaceID?` optional |
| `metadata` | optional | object |
| `durable` | **only durable events** | `{aggregateID:string, seq:Event.Seq(int≥0), version:1\|2}` all required. For session events `aggregateID` = the session ID (observed); `seq` is per-aggregate monotonic, **not** a global sequence. Absent entirely on non-durable events (e.g. `session.idle`, `permission.asked`, `server.connected`, `session.text.delta`) |

**Query filter:** optional `types` — *"Only send events of these types, plus the initial server.connected event. When omitted, all events are sent."* Spec allows a single enum string or an array of them (plus `rpc.*` pattern strings); exact query encoding for multiple values was **not** verified live — safest is to omit `types` (widget wants all session/permission events anyway) or pass one type.

**Widget-relevant event types** (from the `V2Event` union, S2+S3; ~110 union members total — deserialize tolerantly, ignore unknown `type`s):

| `type` | `data` (required fields; spec) | Durable? |
|---|---|---|
| `server.connected` | `{stream?:string}` — stream's random ID | no (no `created`/`location` observed) |
| `session.execution.started` | `{sessionID}` | yes |
| `session.execution.succeeded` | `{sessionID}` | yes |
| `session.execution.failed` | `{sessionID, error}` — `error` (`Session.StructuredError`): `type,message` required; `status?`, `response?{body}`, `retryAfterMs?` optional | yes |
| `session.execution.interrupted` | `{sessionID, reason:"user"\|"shutdown"\|"superseded"\|"inactivity"}` | yes |
| `session.idle` | `{sessionID}` | **no** |
| `session.status` | `{sessionID, status}` — `SessionStatus`: `{type:"idle"}` \| `{type:"busy"}` \| `{type:"retry", attempt, message, next, action?{reason,provider,title,message,label,link?}}` | no |
| `permission.asked` | same fields as `Permission.Request` (§5): `{id, sessionID, action, resources}` required; `save?, metadata?, source?, message?` optional | no |
| `permission.replied` | `{sessionID, requestID, reply:"once"\|"always"\|"reject"}` | no |

(Also seen live, for context: `session.step.*`, `session.text.delta`, `session.tool.*`, `session.usage.updated`, `shell.exited`, … stream verbosely — filter client-side by `type`/`data.sessionID`.)

**Fabricated wire examples:**

```
data: {"id":"evt_fabricated1","type":"server.connected","data":{"stream":"fabricated-stream-id"}}

: heartbeat

data: {"id":"evt_fabricated2","created":1797232220000,"type":"session.execution.started","location":{"directory":"D:\\example-proj"},"data":{"sessionID":"ses_fabricated00000000000001"},"durable":{"aggregateID":"ses_fabricated00000000000001","seq":42,"version":2}}

data: {"id":"evt_fabricated3","created":1797232230000,"type":"session.idle","location":{"directory":"D:\\example-proj"},"data":{"sessionID":"ses_fabricated00000000000001"}}
```

**Widget rule:** state machine per `data.sessionID`: `execution.started`→running; `execution.succeeded/failed/interrupted` or `session.idle`→finished (cross-check §1); `permission.asked`→waiting-on-permission (§5). Reconnect on EOF/heartbeat stall; re-read `service.json` before reconnecting (server may have restarted on a new port/password, §6). Heartbeat comments are keep-alive only — feed them to your read-timeout, not your JSON parser.

## 5. `GET /api/permission/request` — "waiting on permission"

**Live-observed (S1+S7):** no pending requests at sample time:

```json
{"location":{"directory":"D:\\mes"},"data":[]}
```

**Spec** (`permission.request.list`): response required `["location","data"]`, `additionalProperties:false`; `data: Permission.Request[]`; `location: Location.PublicRef` (`{directory}`).

**Critical scoping:** this endpoint is **location-scoped**. Optional query `location[directory]` (*"Location to run the request in, sent as `location[directory]`. Omit to use the server's default location"*). Live proof of the trap: omitting it returned location `C:\Users\<user>` (**not** the caller's cwd `D:\mes`), while `?location[directory]=D:\mes` correctly returned `D:\mes`. **Widget must query per distinct `location.directory` from §2** (or trust `permission.asked` SSE events, which carry `location` + `data.sessionID`).

**Item** (`Permission.Request`; required `id, sessionID, action, resources`; `additionalProperties:false`):

| Field | Type | Notes |
|---|---|---|
| `id` | `Permission.ID` string | request ID (used in reply path) |
| `sessionID` | `Session.ID` | owning session |
| `action` | string | e.g. tool/action being gated |
| `resources` | `string[]` | e.g. paths/commands concerned |
| `save` | `string[]`? | patterns that could be saved as allowed |
| `metadata` | `object`? | free-form |
| `source` | `Permission.Source`? | only variant in spec: `{type:"tool", messageID:string, id:string}` (all required) |
| `message` | `string`? | human-readable prompt |

**Fabricated non-empty example** (shape from spec — a non-empty list was **not** observed live):

```json
{"location":{"directory":"D:\\example-proj"},
 "data":[{"id":"per_fabricated1","sessionID":"ses_fabricated00000000000001",
          "action":"shell","resources":["Remove-Item -Recurse ./build"],
          "save":["Remove-Item ./build/**"],"message":"Allow this command?",
          "source":{"type":"tool","messageID":"msg_fabricated0000000001","id":"call_fabricated1"}}]}
```

**Reply** (bonus, spec-only, S2 PathItem `session.permission.reply`): `POST /api/session/{sessionID}/permission/{requestID}/reply`, body **required** `decision: "once"|"always"|"reject"` (`Permission.Reply`), optional `message:string|null`; `additionalProperties:false`; success = **`204` No Content**. Errors `400/401/404`.

**Widget rule:** "waiting on permission" ⟺ any `Permission.Request` with matching `sessionID` (from `permission.asked` SSE and/or this list per location). Since a blocked session may still appear in §1 as `running`, permission state must override/augment the running state.

## 6. Service discovery + auth (no per-request shelling out)

### Primary: the runtime registration file

**`%USERPROFILE%\.local\state\opencode\service.json`** (161 bytes observed; i.e. `$XDG_STATE_HOME/opencode/service.json` when `XDG_STATE_HOME` is set, else `%USERPROFILE%\.local\state\opencode\service.json` — all `XDG_*` env vars were unset/empty on this machine, yet this path is in use).

Fields (exactly these five, observed live):

| Field | Value shape |
|---|---|
| `id` | string (UUID) — changes per service incarnation |
| `version` | string, e.g. `"2.5.1"` |
| `url` | string, e.g. `"http://0.0.0.0:28894"` — **listen address; dial `127.0.0.1` instead of `0.0.0.0`** (same port) |
| `pid` | integer |
| `password` | string — **token present: yes** (value intentionally not recorded here) |

**Auth header (verified live, S5):** `Authorization: Basic base64("opencode:" + password)`.
Probe results against `GET /api/info`: no-auth → `401`; Bearer `<password>` → `401`; Basic with empty username → `401`; **Basic `opencode:<password>` → `200`**. (The OpenAPI spec documents none of this — `security:[]`, no schemes — so this is empirical; §0 discrepancy #1.)

**Checked and *absent*** (no `service.json` there): `%USERPROFILE%\.local\share\opencode\service.json` (that dir holds the DB/logs), `%LOCALAPPDATA%\opencode\service.json`, `%APPDATA%\opencode\service.json`, `%LOCALAPPDATA%\Temp\opencode\service.json`.

**Rust discovery recipe:**

1. Resolve state dir: `XDG_STATE_HOME` if set/non-empty, else `%USERPROFILE%\.local\state`; read `<state>/opencode/service.json` **once at startup**.
2. `base = url.replace("0.0.0.0", "127.0.0.1")`; build one Basic-auth client (`opencode` / `password`); reuse for all requests + the SSE stream. No `opencode` subprocess anywhere.
3. **Re-read the file on `401`, on SSE EOF/reconnect, and/or when `pid` dies** — a restart rewrites `id`/`url`/`password`. Optionally `watch` the file. Sanity-check `version`/`pid` if you want stale-file detection.
4. Treat a missing/unparseable file or refused connection as "service down" UI state (don't fall back to launching anything without user intent).

Minimal Rust sketch:

```rust
#[derive(serde::Deserialize)]
struct ServiceFile { url: String, password: String, pid: u32, version: String }

fn discover() -> Option<(String, String)> { // (base_url, password)
    let state = std::env::var_os("XDG_STATE_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("state")))?;
    let f: ServiceFile = serde_json::from_reader(
        std::fs::File::open(state.join("opencode").join("service.json")).ok()?).ok()?;
    Some((f.url.replace("0.0.0.0", "127.0.0.1"), f.password))
}
// client: .basic_auth("opencode", Some(&password))  // reqwest-style; same header for SSE
```

### Not the endpoint file: `%USERPROFILE%\.config\opencode\service.json`

This is the service **configuration** (`opencode service get/set`, S6), **not** registration: fields `hostname`, `remote{route}`, `remoteAccepted`, `password` (token present: yes; verified **equal** to the state-file password by boolean comparison only — value never printed). It has **no `url`/`pid`** — don't use it for discovery. Observed `opencode service get` output (note: password and `remote.route` are omitted/redacted there):

```json
{"remote":{},"remoteAccepted":true,"hostname":"0.0.0.0"}
```

(Also unrelated: `<state>\opencode\pty\<uuid>\service.json` describes a persistent-PTY named pipe `\\.\pipe\opencode-pty-…` with its own token — not the HTTP service.)

### Fallback: `opencode service status`

Stdout is **one plain-text line, not JSON** (observed verbatim, exit 0):

```
http://0.0.0.0:28894
```

That yields the URL only — **no password, pid, or version** — so alone it cannot authenticate direct HTTP calls; pair it with the state file's `password` (and re-read that file anyway). The `opencode api …` CLI (`--server <url>` flag exists; `--standalone` runs a private server) performs discovery+auth internally and is fine for debugging, but spawning it per request is exactly what the widget should avoid (process cost + argument quoting).

Env note: shell env contained only the names `OPENCODE`, `OPENCODE_SESSION_ID`, `OPENCODE_TERMINAL` (values not inspected/needs-based); no override env var for service discovery was verified in this research — don't invent one.

## 7. `POST /api/session/{sessionID}/interrupt` — stop a running session

*Spec-derived (S2, `session.interrupt`); **not executed live** (read-only constraint).*

- **Request body: none.** The PathItem defines **no `requestBody`** — send an empty body (or none).
- **Optional query:** `?resume=true|false` (string enum `"true"`|`"false"`): *"Set to true to resume pending steering input and next-in-line control items after interrupting."* Omitted/false = plain stop.
- **Response `200`** is the **bare** `SessionInterruptResponse` (no `data` wrapper in spec): `{interrupted: boolean}` — `interrupted` required; description: *"Whether an active execution owned by this OpenCode process was interrupted."* Operation description: *"Stop the session's agent if it is running in this server process; `interrupted=false` means nothing was running. With `resume=true` it continues with pending steer items, compaction and moves, while queued messages keep waiting."*
- Errors: `400` InvalidRequest, `401` Unauthorized, `404` SessionNotFound.

```http
POST /api/session/ses_fabricated00000000000001/interrupt?resume=false
Authorization: Basic <base64("opencode:"+password)>

→ 200 {"interrupted":true}
```

**Widget rule:** on click, `POST` then expect `session.execution.interrupted` (with `data.reason`, §4) and/or disappearance from §1; `{"interrupted":false}` means it had already finished — treat as success/no-op, not an error. Verify the bare-vs-wrapped response against the live server before relying on it in code (spec-only here).

---

## Appendix — endpoint cheat-sheet for nekopeek

| Purpose | Call | Key response |
|---|---|---|
| Discover service | read `<state>/opencode/service.json` (§6) | `url,pid,version,password(present:yes)` |
| Auth | `Authorization: Basic base64("opencode:"+password)` on every call | `401 {_tag:"UnauthorizedError",message}` if wrong |
| Liveness snapshot | `GET /api/session/active` | `{data:{<sessID>:{"type":"running"}}}` — map membership = running |
| Session metadata | `GET /api/session` | `{data:Session.Info[], cursor{previous,next}}` |
| Live updates | `GET /api/event` (SSE `data:` lines) | envelope `{id,type,data,…}` (§4) |
| Permission queue | `GET /api/permission/request?location[directory]=<dir>` per directory | `{location{directory}, data:Permission.Request[]}` |
| Prompt | `POST /api/session/{id}/prompt` `{text,…}` | `200 {data:Session.Inbox.User}` = queued only |
| Interrupt | `POST /api/session/{id}/interrupt[?resume=true\|false]`, no body | `200 {"interrupted":bool}` (spec) |
| Reply to permission | `POST /api/session/{id}/permission/{reqID}/reply` `{decision}` | `204` (spec) |
| Server identity | `GET /api/info` | bare `{version,pid,urls[],…}` |
