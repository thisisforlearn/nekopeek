<#
.SYNOPSIS
    Smoke test for nekopeek (Tauri Windows widget watching local OpenCode V2).

.DESCRIPTION
    1. Independently verifies the local OpenCode V2 service using the URL and
       password from %USERPROFILE%\.local\state\opencode\service.json
       (HTTP Basic auth: user "opencode", password from that file).
       The password is never printed.
    2. Verifies the built nekopeek.exe exists and is larger than 1 MB.
    3. Unless -SkipExeLaunch is given, launches the exe, waits up to 10 s for
       its main window, then closes it gracefully (CloseMainWindow, 5 s),
       stopping only that PID if it is still alive.
    4. Scans repo text files (README*, LICENSE*, src/**, src-tauri/src/**)
       for accidental committed secrets: the actual service password
       (compared in-memory only, never printed), NEKOPEEK_OPENCODE_PASSWORD=
       assignments with a value, and gtfy-like tokens.

    Exit code is 0 only if every executed step passes.

.PARAMETER ExePath
    Path to nekopeek.exe. Defaults to src-tauri\target\release\nekopeek.exe
    relative to the repo root (the parent of this script's folder).
    Relative paths are resolved against the repo root.

.PARAMETER SkipExeLaunch
    Skip step 3 (launching the exe).

.EXAMPLE
    .\scripts\smoke.ps1

.EXAMPLE
    .\scripts\smoke.ps1 -ExePath "C:\My Apps\nekopeek.exe" -SkipExeLaunch

.NOTES
    PowerShell 5.1 compatible. No external dependencies.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$ExePath,

    [Parameter(Mandatory = $false)]
    [switch]$SkipExeLaunch
)

$ErrorActionPreference = 'Stop'

$script:Results = @()
$script:ServicePassword = $null

function Add-SmokeResult {
    param(
        [Parameter(Mandatory = $true)][string]$Step,
        [Parameter(Mandatory = $true)][string]$Status,
        [Parameter(Mandatory = $true)][string]$Details
    )
    $script:Results += [PSCustomObject]@{
        Step    = $Step
        Status  = $Status
        Details = $Details
    }
    Write-Host ('[{0}] {1}: {2}' -f $Status, $Step, $Details)
}

function Update-StepProgress {
    param(
        [Parameter(Mandatory = $true)][int]$Id,
        [Parameter(Mandatory = $true)][string]$Activity,
        [Parameter(Mandatory = $true)][string]$Status,
        [int]$PercentComplete = 0
    )
    if ($PercentComplete -lt 0) { $PercentComplete = 0 }
    if ($PercentComplete -gt 100) { $PercentComplete = 100 }
    Write-Progress -Id $Id -Activity $Activity -Status $Status -PercentComplete $PercentComplete
}

function Complete-StepProgress {
    param(
        [Parameter(Mandatory = $true)][int]$Id,
        [Parameter(Mandatory = $true)][string]$Activity
    )
    Write-Progress -Id $Id -Activity $Activity -Status 'Done' -Completed
}

function Protect-SecretText {
    # Redact the service password from any text that might end up in output.
    param([AllowNull()][AllowEmptyString()][string]$Text)
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    if (-not [string]::IsNullOrEmpty($script:ServicePassword)) {
        $Text = $Text.Replace($script:ServicePassword, '***')
        # Also redact base64 forms (round1 F-11): errors echoing request
        # headers would otherwise leak a trivially decodable credential.
        $enc = [System.Text.Encoding]::UTF8
        foreach ($plain in @($script:ServicePassword, ('opencode:' + $script:ServicePassword))) {
            $b64 = [Convert]::ToBase64String($enc.GetBytes($plain))
            if (-not [string]::IsNullOrEmpty($b64)) { $Text = $Text.Replace($b64, '***') }
        }
    }
    return $Text
}

function Get-CollectionCount {
    # Best-effort count for /api/session and /api/session/active responses,
    # which may be a bare array, a wrapper object, or a single object.
    param([AllowNull()]$Value)

    if ($null -eq $Value) { return 0 }
    if ($Value -is [System.Array]) { return $Value.Count }

    foreach ($name in @('sessions', 'data', 'items', 'results', 'result', 'value', 'active')) {
        $prop = $null
        try { $prop = $Value.PSObject.Properties[$name] } catch { $prop = $null }
        if ($null -ne $prop -and $null -ne $prop.Value) {
            if ($prop.Value -is [System.Array]) { return $prop.Value.Count }
        }
    }

    $props = @($Value.PSObject.Properties)
    if ($props.Count -eq 0) { return 0 }
    return 1
}

function Get-VersionString {
    param([AllowNull()]$Info)
    if ($null -eq $Info) { return $null }
    try {
        if (-not [string]::IsNullOrWhiteSpace([string]$Info.version)) { return [string]$Info.version }
    } catch { }
    try {
        if ($null -ne $Info.data -and -not [string]::IsNullOrWhiteSpace([string]$Info.data.version)) { return [string]$Info.data.version }
    } catch { }
    try {
        if ($null -ne $Info.info -and -not [string]::IsNullOrWhiteSpace([string]$Info.info.version)) { return [string]$Info.info.version }
    } catch { }
    return $null
}

function Get-SafeUrlDescription {
    # Scheme/host/port only: never echo any userinfo that might be in the URL.
    param([AllowNull()][AllowEmptyString()][string]$Url)
    if ([string]::IsNullOrWhiteSpace($Url)) { return '<no url>' }
    try {
        $uri = [System.Uri]$Url
        if ($uri.IsAbsoluteUri -and -not [string]::IsNullOrEmpty($uri.Host)) {
            $portPart = ''
            if (-not $uri.IsDefaultPort) { $portPart = ':' + $uri.Port }
            return ($uri.Scheme + '://' + $uri.Host + $portPart)
        }
    } catch { }
    return '<url>'
}

# --------------------------------------------------------------------------
# Repo root and exe path (resolve against repo root, tolerate spaces).
# --------------------------------------------------------------------------
if (-not [string]::IsNullOrWhiteSpace($PSScriptRoot)) {
    $repoRoot = Split-Path -Parent $PSScriptRoot
} else {
    $repoRoot = (Get-Location).Path
}
if ([string]::IsNullOrWhiteSpace($repoRoot)) { $repoRoot = (Get-Location).Path }

if ([string]::IsNullOrWhiteSpace($ExePath)) {
    $ExePath = Join-Path $repoRoot 'src-tauri\target\release\nekopeek.exe'
} elseif (-not [System.IO.Path]::IsPathRooted($ExePath)) {
    $ExePath = Join-Path $repoRoot $ExePath
}

$buildCommand = 'bun install; bun run build; bunx tauri build'
$exeOk = $false
$serviceUrl = $null
$headers = $null

# ==========================================================================
# Step 1: OpenCode service (independent of nekopeek).
# ==========================================================================
$step1Activity = 'nekopeek smoke: Step 1/4 - OpenCode service'
Update-StepProgress -Id 1 -Activity $step1Activity -Status 'Reading service.json' -PercentComplete 0
try {
    $step1Errors = @()
    $version = $null
    $activeCount = $null
    $sessionCount = $null
    $urlDescription = '<unknown>'

    if ([string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        throw 'USERPROFILE environment variable is not set; cannot locate service.json.'
    }
    $servicePath = Join-Path $env:USERPROFILE '.local\state\opencode\service.json'
    Update-StepProgress -Id 1 -Activity $step1Activity -Status ('Reading ' + $servicePath) -PercentComplete 5

    if (-not (Test-Path -LiteralPath $servicePath -PathType Leaf)) {
        throw ("service.json not found at '{0}'. Start the OpenCode V2 service so it writes that file, then re-run. Refusing to fall back to unauthenticated guessing." -f $servicePath)
    }

    $raw = Get-Content -LiteralPath $servicePath -Raw -ErrorAction Stop
    if ([string]::IsNullOrWhiteSpace($raw)) {
        throw ("service.json at '{0}' is empty." -f $servicePath)
    }
    $doc = $raw | ConvertFrom-Json -ErrorAction Stop

    $serviceUrl = [string]$doc.url
    $servicePassword = [string]$doc.password
    if (-not [string]::IsNullOrWhiteSpace($servicePassword)) {
        $script:ServicePassword = $servicePassword
    }

    if ([string]::IsNullOrWhiteSpace($serviceUrl)) {
        throw "service.json at '$servicePath' has no usable 'url' field."
    }
    if ([string]::IsNullOrWhiteSpace($servicePassword)) {
        throw "service.json at '$servicePath' has no usable 'password' field."
    }

    while ($serviceUrl.EndsWith('/')) {
        $serviceUrl = $serviceUrl.Substring(0, $serviceUrl.Length - 1)
    }
    # The service binds 0.0.0.0; dial loopback instead (0.0.0.0 is not a
    # routable destination for HTTP clients).
    $serviceUrl = $serviceUrl -replace '://0\.0\.0\.0(:|/|$)', '://127.0.0.1$1'
    # Strict loopback validation (round2): reject userinfo tricks and
    # any non-loopback host before sending credentials anywhere.
    if ($serviceUrl -notmatch '^https?://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(/.*)?$') {
        throw "service.json url is not a loopback URL; refusing to send credentials to it."
    }
    $urlDescription = Get-SafeUrlDescription $serviceUrl

    $basicBytes = [System.Text.Encoding]::UTF8.GetBytes('opencode:' + $servicePassword)
    $basicToken = [System.Convert]::ToBase64String($basicBytes)
    $basicBytes = $null
    $headers = @{
        Authorization = ('Basic ' + $basicToken)
        Accept        = 'application/json'
    }
    $basicToken = $null

    Update-StepProgress -Id 1 -Activity $step1Activity -Status 'GET /api/info' -PercentComplete 20
    try {
        $info = Invoke-RestMethod -Uri ($serviceUrl + '/api/info') -Headers $headers -Method Get -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
        $version = Get-VersionString $info
        if ([string]::IsNullOrWhiteSpace($version)) {
            $step1Errors += '/api/info returned no version field'
        } elseif (-not $version.StartsWith('2.')) {
            $step1Errors += ("/api/info version '{0}' does not start with '2.'" -f $version)
        }
    } catch {
        $step1Errors += ('GET /api/info failed: ' + (Protect-SecretText $_.Exception.Message))
    }

    Update-StepProgress -Id 1 -Activity $step1Activity -Status 'GET /api/session/active' -PercentComplete 50
    try {
        $active = Invoke-RestMethod -Uri ($serviceUrl + '/api/session/active') -Headers $headers -Method Get -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
        $activeCount = Get-CollectionCount $active
    } catch {
        $step1Errors += ('GET /api/session/active failed: ' + (Protect-SecretText $_.Exception.Message))
    }

    Update-StepProgress -Id 1 -Activity $step1Activity -Status 'GET /api/session' -PercentComplete 80
    try {
        $sessions = Invoke-RestMethod -Uri ($serviceUrl + '/api/session') -Headers $headers -Method Get -TimeoutSec 10 -MaximumRedirection 0 -ErrorAction Stop
        $sessionCount = Get-CollectionCount $sessions
    } catch {
        $step1Errors += ('GET /api/session failed: ' + (Protect-SecretText $_.Exception.Message))
    }

    if ($step1Errors.Count -gt 0) {
        throw ($step1Errors -join '; ')
    }

    $details = ('url={0}; version={1}; /api/session/active count={2}; /api/session count={3}' -f $urlDescription, $version, $activeCount, $sessionCount)
    Add-SmokeResult -Step 'OpenCode service' -Status 'PASS' -Details $details
} catch {
    Add-SmokeResult -Step 'OpenCode service' -Status 'FAIL' -Details (Protect-SecretText $_.Exception.Message)
} finally {
    Complete-StepProgress -Id 1 -Activity $step1Activity
}

# ==========================================================================
# Step 2: Built exe exists and is not a stub.
# ==========================================================================
$step2Activity = 'nekopeek smoke: Step 2/4 - Built exe'
Update-StepProgress -Id 2 -Activity $step2Activity -Status 'Checking exe exists' -PercentComplete 10
try {
    if (-not (Test-Path -LiteralPath $ExePath -PathType Leaf)) {
        throw ("nekopeek.exe not found at '{0}'. Build it from the repo root ('{1}') with: {2}" -f $ExePath, $repoRoot, $buildCommand)
    }

    $exeItem = Get-Item -LiteralPath $ExePath -ErrorAction Stop
    $size = [long]$exeItem.Length
    if ($size -le 1048576) {
        throw ("nekopeek.exe at '{0}' is only {1} bytes (expected > 1 MB); the build looks incomplete. Rebuild from the repo root with: {2}" -f $ExePath, $size, $buildCommand)
    }

    $exeOk = $true
    Add-SmokeResult -Step 'Built exe' -Status 'PASS' -Details ("exists; size={0} bytes; path={1}" -f $size, $ExePath)
} catch {
    Add-SmokeResult -Step 'Built exe' -Status 'FAIL' -Details (Protect-SecretText $_.Exception.Message)
} finally {
    Complete-StepProgress -Id 2 -Activity $step2Activity
}

# ==========================================================================
# Step 3: Launch exe, wait for its window, close it gracefully.
# Only ever touches the PID we launched ourselves.
# ==========================================================================
$step3Activity = 'nekopeek smoke: Step 3/4 - Exe launch'
Update-StepProgress -Id 3 -Activity $step3Activity -Status 'Preparing launch check' -PercentComplete 0
try {
    if ($SkipExeLaunch) {
        Add-SmokeResult -Step 'Exe launch' -Status 'SKIP' -Details 'Skipped (-SkipExeLaunch).'
    } elseif (-not $exeOk) {
        Add-SmokeResult -Step 'Exe launch' -Status 'SKIP' -Details 'Skipped because the built-exe check failed.'
    } else {
        $proc = $null
        try {
            $startedAt = Get-Date
            $exeDir = Split-Path -Parent $ExePath
            Update-StepProgress -Id 3 -Activity $step3Activity -Status 'Launching exe' -PercentComplete 5
            $proc = Start-Process -FilePath $ExePath -WorkingDirectory $exeDir -PassThru -ErrorAction Stop
            if ($null -eq $proc) {
                throw 'Start-Process returned no process object.'
            }

            $step3Failure = ''
            $windowSeen = $false
            $windowTitle = ''
            $windowHandle = [System.IntPtr]::Zero
            $deadline = $startedAt.AddSeconds(10)

            Update-StepProgress -Id 3 -Activity $step3Activity -Status 'Waiting up to 10s for main window' -PercentComplete 10
            while ((Get-Date) -lt $deadline) {
                try { $proc.Refresh() } catch { }
                if ($proc.HasExited) { break }

                $windowHandle = $proc.MainWindowHandle
                try { $windowTitle = $proc.MainWindowTitle } catch { $windowTitle = '' }
                if ($windowHandle -ne [System.IntPtr]::Zero) {
                    $windowSeen = $true
                    break
                }

                $elapsedSeconds = ((Get-Date) - $startedAt).TotalSeconds
                $pct = [int](10 + (90 * ($elapsedSeconds / 10.0)))
                if ($pct -gt 99) { $pct = 99 }
                Update-StepProgress -Id 3 -Activity $step3Activity -Status 'Waiting up to 10s for main window' -PercentComplete $pct
                Start-Sleep -Milliseconds 250
            }

            try { $proc.Refresh() } catch { }
            if ($proc.HasExited) {
                $exitCodeText = 'unknown'
                try { $exitCodeText = [string]$proc.ExitCode } catch { $exitCodeText = 'unknown' }
                $step3Failure = ("nekopeek (PID {0}) exited early (exit code {1}) before showing a main window." -f $proc.Id, $exitCodeText)
            } elseif (-not $windowSeen) {
                # One last check: the handle may have appeared after the final poll.
                $windowHandle = $proc.MainWindowHandle
                try { $windowTitle = $proc.MainWindowTitle } catch { $windowTitle = '' }
                if ($windowHandle -eq [System.IntPtr]::Zero) {
                    $step3Failure = ("nekopeek (PID {0}) showed no main window within 10 seconds (MainWindowHandle=0, MainWindowTitle='{1}')." -f $proc.Id, $windowTitle)
                } else {
                    $windowSeen = $true
                }
            }

            # Graceful close first, then stop only this PID if it ignores it.
            $closeOutcome = 'process already exited'
            if (-not $proc.HasExited) {
                Update-StepProgress -Id 3 -Activity $step3Activity -Status 'Closing window gracefully' -PercentComplete 90
                $closeSent = $false
                try { $closeSent = [bool]$proc.CloseMainWindow() } catch { $closeSent = $false }

                $null = $proc.WaitForExit(5000)
                try { $proc.Refresh() } catch { }
                if ($proc.HasExited) {
                    if ($closeSent) {
                        $closeOutcome = 'closed gracefully via CloseMainWindow'
                    } else {
                        $closeOutcome = 'exited after CloseMainWindow attempt'
                    }
                } else {
                    Stop-Process -Id $proc.Id -Force -ErrorAction Stop
                    $null = $proc.WaitForExit(5000)
                    try { $proc.Refresh() } catch { }
                    if ($proc.HasExited) {
                        $closeOutcome = 'did not exit on CloseMainWindow; stopped by PID'
                    } else {
                        $step3Failure = ("nekopeek (PID {0}) is still alive after CloseMainWindow and Stop-Process." -f $proc.Id)
                        $closeOutcome = 'still alive after Stop-Process'
                    }
                }
            }

            if (-not [string]::IsNullOrWhiteSpace($step3Failure)) {
                throw $step3Failure
            }

            $details = ("PID={0}; title='{1}'; handle=0x{2}; {3}" -f $proc.Id, $windowTitle, $windowHandle.ToString('X'), $closeOutcome)
            Add-SmokeResult -Step 'Exe launch' -Status 'PASS' -Details $details
        } catch {
            Add-SmokeResult -Step 'Exe launch' -Status 'FAIL' -Details (Protect-SecretText $_.Exception.Message)
        } finally {
            # Safety net: if anything above left our own process running, stop
            # only that PID. Never touches opencode or any other process.
            if ($null -ne $proc) {
                try {
                    try { $proc.Refresh() } catch { }
                    if (-not $proc.HasExited) {
                        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
                        $null = $proc.WaitForExit(3000)
                    }
                } catch { }
                try { $proc.Dispose() } catch { }
            }
        }
    }
} catch {
    Add-SmokeResult -Step 'Exe launch' -Status 'FAIL' -Details (Protect-SecretText $_.Exception.Message)
} finally {
    Complete-StepProgress -Id 3 -Activity $step3Activity
}

# ==========================================================================
# Step 4: Basic secrets scan (never prints matched values).
# Scope: whole repo text tree except build/cache/output dirs
# (node_modules, dist, target, .cargo-home, .bun-cache, .localappdata,
# .tmp, .git, Browser-images). Round1 F-11.
# ==========================================================================
$step4Activity = 'nekopeek smoke: Step 4/4 - Secrets scan'
Update-StepProgress -Id 4 -Activity $step4Activity -Status 'Collecting files to scan' -PercentComplete 0
try {
    $scanFiles = @()
    $seenPaths = @{}
    $repoRootPrefixForScan = $repoRoot.TrimEnd('\', '/') + '\'

    $excludeDirs = @('node_modules', 'dist', 'target', '.cargo-home', '.bun-cache', '.localappdata', '.tmp', '.git', 'Browser-images')
    $allFiles = @(Get-ChildItem -LiteralPath $repoRoot -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object {
        $rel = $_.FullName.Substring($repoRootPrefixForScan.Length)
        $parts = $rel -split '[\\/]'
        -not ($parts | Where-Object { $excludeDirs -contains $_ })
    })
    foreach ($f in $allFiles) {
        if (-not $seenPaths.ContainsKey($f.FullName)) {
            $seenPaths[$f.FullName] = $true
            $scanFiles += $f
        }
    }

    # Skip obviously binary files; these directories should be text-only.
    $binaryExts = @('.exe', '.dll', '.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.eot', '.pdf', '.zip', '.lib', '.pdb')
    $textFiles = @()
    foreach ($f in $scanFiles) {
        $ext = $f.Extension.ToLowerInvariant()
        if (($binaryExts -contains $ext) -or ($f.Length -gt 2097152)) { continue }
        $textFiles += $f
    }

    if ($textFiles.Count -eq 0) {
        throw 'Secrets scan found no text files to scan (expected README*/LICENSE* at repo root, src/**, or src-tauri/src/**).'
    }

    $envAssignPattern = '(?i)NEKOPEEK_OPENCODE_PASSWORD\s*=\s*([^\s]+)'
    $placeholderValues = @('', 'example', 'placeholder', 'changeme', 'your-password', 'your_password', 'your-password-here', '{password}', '<password>', '<your-password>', 'xxx', 'xxxx', '***', 'null', 'none')

    $hits = @()
    $scanErrors = @()
    $passwordLoaded = -not [string]::IsNullOrEmpty($script:ServicePassword)
    $script:PasswordB64Forms = @()
    if ($passwordLoaded) {
        $enc = [System.Text.Encoding]::UTF8
        $script:PasswordB64Forms += [Convert]::ToBase64String($enc.GetBytes($script:ServicePassword))
        $script:PasswordB64Forms += [Convert]::ToBase64String($enc.GetBytes('opencode:' + $script:ServicePassword))
    }
    $repoRootPrefix = $repoRoot.TrimEnd('\', '/') + '\'

    $index = 0
    foreach ($file in $textFiles) {
        $index++
        $pct = [int](100 * $index / $textFiles.Count)
        Update-StepProgress -Id 4 -Activity $step4Activity -Status ('Scanning ' + $file.Name) -PercentComplete $pct

        $relativePath = $file.FullName
        if ($relativePath.StartsWith($repoRootPrefix)) {
            $relativePath = $relativePath.Substring($repoRootPrefix.Length)
        }

        $lines = $null
        try {
            $lines = @(Get-Content -LiteralPath $file.FullName -ErrorAction Stop)
        } catch {
            $scanErrors += ('{0}: could not read file ({1})' -f $relativePath, (Protect-SecretText $_.Exception.Message))
            continue
        }

        for ($i = 0; $i -lt $lines.Count; $i++) {
            $lineText = [string]$lines[$i]
            if ([string]::IsNullOrEmpty($lineText)) { continue }
            $lineNumber = $i + 1

            if ($passwordLoaded -and $lineText.Contains($script:ServicePassword)) {
                $hits += ('{0}:{1} [actual service password]' -f $relativePath, $lineNumber)
                continue
            }

            # Base64 forms (round1 F-11): the credential as it appears in
            # an Authorization header must also never be committed.
            if ($passwordLoaded) {
                foreach ($form in $script:PasswordB64Forms) {
                    if ($lineText.Contains($form)) {
                        $hits += ('{0}:{1} [base64 service credential]' -f $relativePath, $lineNumber)
                        break
                    }
                }
            }

            $envMatch = [regex]::Match($lineText, $envAssignPattern)
            if ($envMatch.Success) {
                $candidate = $envMatch.Groups[1].Value.Trim().Trim('"').Trim("'").Trim('`')
                $candidate = $candidate.TrimEnd([char[]]@(',', ';', ')', ']', '}'))
                $lower = $candidate.ToLowerInvariant()
                $isPlaceholder = ($placeholderValues -contains $lower) -or $lower.StartsWith('<') -or $lower.StartsWith('$')
                if (-not $isPlaceholder -and -not [string]::IsNullOrWhiteSpace($candidate)) {
                    $hits += ('{0}:{1} [NEKOPEEK_OPENCODE_PASSWORD value]' -f $relativePath, $lineNumber)
                }
            }

            if ([regex]::IsMatch($lineText, '(?i)gtfy[ac]\.[A-Za-z0-9_\-]{6,}')) {
                $hits += ('{0}:{1} [gtfy-like token]' -f $relativePath, $lineNumber)
            }
        }
    }

    $problems = @()
    if ($scanErrors.Count -gt 0) { $problems += $scanErrors }
    if ($hits.Count -gt 0) { $problems += $hits }

    if ($problems.Count -gt 0) {
        $shown = @($problems | Select-Object -First 20) -join '; '
        if ($problems.Count -gt 20) {
            $shown = $shown + ('; (+{0} more)' -f ($problems.Count - 20))
        }
        throw ('{0} problem(s) found while scanning {1} file(s): {2}' -f $problems.Count, $textFiles.Count, $shown)
    }

    $details = ('scanned {0} file(s); no hits' -f $textFiles.Count)
    if (-not $passwordLoaded) {
        $details = $details + '; actual-password check unavailable (service password not loaded, see Step 1)'
    }
    Add-SmokeResult -Step 'Secrets scan' -Status 'PASS' -Details $details
} catch {
    Add-SmokeResult -Step 'Secrets scan' -Status 'FAIL' -Details (Protect-SecretText $_.Exception.Message)
} finally {
    Complete-StepProgress -Id 4 -Activity $step4Activity
}

# ==========================================================================
# Summary and exit code.
# ==========================================================================
Write-Host ''
Write-Host '===== nekopeek smoke test summary ====='
Write-Host ('{0,-22} {1,-6} {2}' -f 'Step', 'Status', 'Details')
Write-Host ('{0,-22} {1,-6} {2}' -f '----------------------', '------', '-------')
foreach ($result in $script:Results) {
    Write-Host ('{0,-22} {1,-6} {2}' -f $result.Step, $result.Status, $result.Details)
}

$failedResults = @($script:Results | Where-Object { $_.Status -eq 'FAIL' })
$overallPassed = ($failedResults.Count -eq 0)

Write-Host ''
if ($overallPassed) {
    Write-Host 'RESULT: PASS'
} else {
    Write-Host 'RESULT: FAIL'
}

# Drop secrets from memory before exiting.
$script:ServicePassword = $null
$headers = $null

if ($overallPassed) {
    exit 0
} else {
    exit 1
}
