import { describe, expect, it } from "vitest";
import { fmtElapsed, fmtTokens, moodFor } from "./format";
import type { MoodInput } from "./format";

describe("fmtElapsed", () => {
  it.each([
    { ms: 0, expected: "00:00" },
    { ms: 999, expected: "00:00" },
    { ms: 1000, expected: "00:01" },
    { ms: 59_000, expected: "00:59" },
    { ms: 59_999, expected: "00:59" },
    { ms: 60_000, expected: "01:00" },
    { ms: 3_599_000, expected: "59:59" },
    { ms: 3_599_999, expected: "59:59" },
    { ms: 3_600_000, expected: "1:00:00" },
    { ms: 3_661_000, expected: "1:01:01" },
    { ms: 36_000_000, expected: "10:00:00" },
    { ms: -1, expected: "00:00" },
    { ms: -60_000, expected: "00:00" },
  ])("$ms ms -> $expected", ({ ms, expected }) => {
    expect(fmtElapsed(ms)).toBe(expected);
  });
});

describe("fmtTokens", () => {
  it.each([
    { n: 0, expected: "0" },
    { n: 999, expected: "999" },
    { n: 1000, expected: "1.0k" },
    { n: 1499, expected: "1.5k" },
    { n: 4200, expected: "4.2k" },
    // Just below 1M stays in the "k" branch and rounds up to 1000.0k.
    { n: 999_999, expected: "1000.0k" },
    { n: 1_000_000, expected: "1.0M" },
    { n: 1_500_000, expected: "1.5M" },
    { n: 2_500_000, expected: "2.5M" },
    { n: -1, expected: "0" },
    { n: -100_000, expected: "0" },
    { n: 999.4, expected: "999" },
    { n: 999.6, expected: "1000" },
  ])("$n -> $expected", ({ n, expected }) => {
    expect(fmtTokens(n)).toBe(expected);
  });
});

const NOW = 1_000_000;

function mood(overrides: Partial<MoodInput>): MoodInput {
  return {
    online: true,
    pendingPermissions: 0,
    anyRunning: false,
    lastDoneAt: 0,
    now: NOW,
    ...overrides,
  };
}

describe("moodFor priority", () => {
  it("offline wins over everything (worried + done + running)", () => {
    expect(
      moodFor(
        mood({
          online: false,
          pendingPermissions: 3,
          anyRunning: true,
          lastDoneAt: NOW,
        }),
      ),
    ).toBe("offline");
  });

  it("offline when otherwise idle", () => {
    expect(moodFor(mood({ online: false }))).toBe("offline");
  });

  it("worried beats done and running", () => {
    expect(
      moodFor(
        mood({
          pendingPermissions: 2,
          anyRunning: true,
          lastDoneAt: NOW,
        }),
      ),
    ).toBe("worried");
  });

  it("worried beats running when there is no recent done", () => {
    expect(
      moodFor(mood({ pendingPermissions: 1, anyRunning: true })),
    ).toBe("worried");
  });

  it("worried beats done when not running", () => {
    expect(
      moodFor(mood({ pendingPermissions: 1, lastDoneAt: NOW })),
    ).toBe("worried");
  });

  it("worried with only a pending permission", () => {
    expect(moodFor(mood({ pendingPermissions: 1 }))).toBe("worried");
  });
});

describe("moodFor done window (12s)", () => {
  it("done at the moment of completion (0ms ago)", () => {
    expect(moodFor(mood({ lastDoneAt: NOW }))).toBe("done");
  });

  it("done 11999ms after completion", () => {
    expect(moodFor(mood({ lastDoneAt: NOW - 11_999 }))).toBe("done");
  });

  it("running beats done within the window (round1 C-07)", () => {
    expect(
      moodFor(mood({ anyRunning: true, lastDoneAt: NOW - 1_000 })),
    ).toBe("running");
  });

  it("NaN elapsed formats as 00:00", () => {
    expect(fmtElapsed(Number.NaN)).toBe("00:00");
    expect(fmtTokens(Number.NaN)).toBe("0");
  });

  it("not done at exactly 12000ms ago -> idle", () => {
    expect(moodFor(mood({ lastDoneAt: NOW - 12_000 }))).toBe("idle");
  });

  it("not done at exactly 12000ms ago -> running if anyRunning", () => {
    expect(
      moodFor(mood({ anyRunning: true, lastDoneAt: NOW - 12_000 })),
    ).toBe("running");
  });

  it("not done 60000ms after completion -> idle", () => {
    expect(moodFor(mood({ lastDoneAt: NOW - 60_000 }))).toBe("idle");
  });
});

describe("moodFor lastDoneAt = 0 (never done)", () => {
  it("never done even when now is within 12s of the epoch -> idle", () => {
    expect(moodFor(mood({ lastDoneAt: 0, now: 5_000 }))).toBe("idle");
  });

  it("never done even when now is within 12s of the epoch -> running", () => {
    expect(
      moodFor(mood({ lastDoneAt: 0, now: 5_000, anyRunning: true })),
    ).toBe("running");
  });
});

describe("moodFor running and idle", () => {
  it("running when anyRunning and no recent done", () => {
    expect(moodFor(mood({ anyRunning: true }))).toBe("running");
  });

  it("running after the done window has expired (60s ago)", () => {
    expect(
      moodFor(mood({ anyRunning: true, lastDoneAt: NOW - 60_000 })),
    ).toBe("running");
  });

  it("idle when online with nothing pending, running, or recently done", () => {
    expect(moodFor(mood({}))).toBe("idle");
  });

  it("negative pendingPermissions does not trigger worried", () => {
    expect(moodFor(mood({ pendingPermissions: -1 }))).toBe("idle");
  });

  it("done when lastDoneAt is slightly in the future (clock skew)", () => {
    expect(moodFor(mood({ lastDoneAt: NOW + 5_000 }))).toBe("done");
  });
});

// Case count: 13 (fmtElapsed) + 13 (fmtTokens) + 19 (moodFor) = 45 cases.
