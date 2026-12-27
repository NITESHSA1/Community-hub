<#
.SYNOPSIS
    Loads repo-root .env into the current process and starts the Spring Boot backend.

.DESCRIPTION
    Reads key=value entries from .env (next to backend/), sets them as process-scoped
    environment variables without ever printing their values, verifies required keys
    are present, overrides any stale SERVER_PORT from the caller's shell (using .env's
    SERVER_PORT when set, otherwise defaulting to 8082), and runs `mvn spring-boot:run`.

.PARAMETER EnvFile
    Optional path to an env file. Defaults to <repo-root>/.env.

.PARAMETER DryRun
    Validate .env parsing and required keys without starting Maven or printing values.
#>
[CmdletBinding()]
param(
    [string]$EnvFile = '',
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($EnvFile)) {
    $EnvFile = Join-Path $repoRoot '.env'
}
$backendDir = Join-Path $repoRoot 'backend'

if (-not (Test-Path -LiteralPath $EnvFile -PathType Leaf)) {
    Write-Error "Environment file not found: $EnvFile. Copy .env.example to .env and fill in local values."
    exit 1
}

if (-not (Test-Path -LiteralPath $backendDir -PathType Container)) {
    Write-Error "Backend directory not found: $backendDir"
    exit 1
}

$loadedCount = 0
$lineNumber = 0
$serverPortFromEnvFile = $null
$lines = Get-Content -LiteralPath $EnvFile -Encoding UTF8

foreach ($rawLine in $lines) {
    $lineNumber++
    $line = $rawLine.Trim()

    # Skip blank lines and full-line comments
    if ([string]::IsNullOrWhiteSpace($line) -or $line.StartsWith('#')) {
        continue
    }

    # Allow optional leading "export " prefix
    if ($line -match '^export\s+(.*)$') {
        $line = $Matches[1].Trim()
    }

    $eqIndex = $line.IndexOf('=')
    if ($eqIndex -lt 1) {
        Write-Error "Invalid line $lineNumber in .env (expected KEY=VALUE)."
        exit 1
    }

    $key = $line.Substring(0, $eqIndex).Trim()
    if ($key -notmatch '^[A-Za-z_][A-Za-z0-9_]*$') {
        Write-Error "Invalid environment variable name on line $lineNumber in .env."
        exit 1
    }

    $value = $line.Substring($eqIndex + 1).Trim()

    # Strip matching surrounding single or double quotes (keep inner '=' intact)
    if ($value.Length -ge 2) {
        if (($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))) {
            $value = $value.Substring(1, $value.Length - 2)
        }
    }

    if ($key -eq 'SERVER_PORT' -and -not [string]::IsNullOrWhiteSpace($value)) {
        $serverPortFromEnvFile = $value
    }

    [Environment]::SetEnvironmentVariable($key, $value, 'Process')
    $loadedCount++
}

# Always override any stale SERVER_PORT left in the caller's shell.
# Use SERVER_PORT from .env when set; otherwise default to 8082.
$effectivePort = if ($null -ne $serverPortFromEnvFile) { $serverPortFromEnvFile } else { '8082' }
[Environment]::SetEnvironmentVariable('SERVER_PORT', $effectivePort, 'Process')

$requiredKeys = @('DB_URL', 'DB_USERNAME', 'DB_PASSWORD', 'JWT_SECRET')
$missingKeys = @()
foreach ($req in $requiredKeys) {
    if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($req, 'Process'))) {
        $missingKeys += $req
    }
}

if ($missingKeys.Count -gt 0) {
    Write-Error "Missing required environment variable(s) in .env: $($missingKeys -join ', ')"
    exit 1
}

Write-Host "Loaded $loadedCount variable(s) from .env (values hidden). Backend port: $effectivePort."

if ($DryRun) {
    Write-Host 'DryRun complete: .env is valid and required keys are set.'
    exit 0
}

if (-not (Get-Command 'mvn' -ErrorAction SilentlyContinue)) {
    Write-Error 'Maven (mvn) not found on PATH.'
    exit 1
}

Push-Location -LiteralPath $backendDir
try {
    Write-Host 'Starting Spring Boot backend...'
    & mvn spring-boot:run
    $exitCode = $LASTEXITCODE
}
finally {
    Pop-Location
}

exit $exitCode
