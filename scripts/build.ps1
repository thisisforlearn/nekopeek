<#
.SYNOPSIS
  nekopeek build pipeline: quality gates, then the Tauri release build.

.DESCRIPTION
  Runs rustfmt check, Clippy (-D warnings), cargo test, tsc --noEmit,
  Vitest, and the frontend production build, stopping at the first
  failure. With -Release (default) it then runs `tauri build`.
  Use -SkipRelease to only run the gates.

  Caches are redirected into the repo (.cargo-home, .bun-cache) so the
  build never depends on free space on C:. Set -UseDefaultCaches to use
  the normal per-user caches instead.

.EXAMPLE
  pwsh -File scripts\build.ps1
  pwsh -File scripts\build.ps1 -SkipRelease
#>
[CmdletBinding()]
param(
    [switch]$SkipRelease,
    [switch]$UseDefaultCaches
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

if (-not $UseDefaultCaches) {
    $env:CARGO_HOME = Join-Path $repo '.cargo-home'
    $env:BUN_INSTALL_CACHE_DIR = Join-Path $repo '.bun-cache'
    $env:LOCALAPPDATA = Join-Path $repo '.localappdata'
    $env:TEMP = Join-Path $repo '.tmp'
    $env:TMP = Join-Path $repo '.tmp'
    New-Item -ItemType Directory -Force $env:LOCALAPPDATA, $env:TEMP | Out-Null
}

function Invoke-Step {
    param([string]$Name, [scriptblock]$Body)
    Write-Progress -Activity 'nekopeek build' -Status $Name -PercentComplete 0
    & $Body
    if ($LASTEXITCODE -ne 0) {
        Write-Progress -Activity 'nekopeek build' -Completed
        throw "Step failed ($LASTEXITCODE): $Name"
    }
    Write-Host "PASS  $Name"
}

Invoke-Step 'install (frozen)'     { bun install --frozen-lockfile }
Invoke-Step 'rustfmt check'        { cargo fmt --manifest-path src-tauri\Cargo.toml -- --check }
Invoke-Step 'clippy (-D warnings)' { cargo clippy --locked --manifest-path src-tauri\Cargo.toml --all-targets -- -D warnings }
Invoke-Step 'cargo test'           { cargo test --locked --manifest-path src-tauri\Cargo.toml }
Invoke-Step 'tsc --noEmit'         { bunx tsc --noEmit }
Invoke-Step 'vitest'               { bun run test }
Invoke-Step 'frontend build'       { bun run build }

if (-not $SkipRelease) {
    Invoke-Step 'tauri build (release)' { bunx tauri build }
    Write-Host ''
    Write-Host 'Release exe: src-tauri\target\release\nekopeek.exe'
    Write-Host 'Smoke test:  pwsh -File scripts\smoke.ps1'
} else {
    Write-Host ''
    Write-Host 'Gates passed. Release build skipped (-SkipRelease).'
}

Write-Progress -Activity 'nekopeek build' -Completed
