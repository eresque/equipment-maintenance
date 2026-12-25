# Orchestrate only a disposable Compose project. Works in Windows PowerShell and pwsh.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$nonce = [guid]::NewGuid().ToString('N').Substring(0,12)
$project = "techpost-drill-$nonce"
$compose = @('compose','--progress','quiet','-p',$project,'-f','compose.ops.yaml','-f','ops/drill.yaml')
$baseline = '317e0a1b00ec99c6b7490599cdf842cb5a24f4ec'
$old = Join-Path ([IO.Path]::GetTempPath()) $project
$previous = @{}
foreach ($key in @('RELEASE','OPS_DB_PASSWORD','OPS_DEMO_PASSWORD','BACKUP_KEEP','BACKUP_INTERVAL')) {
    $previous[$key] = [Environment]::GetEnvironmentVariable($key)
}

function Invoke-DrillDocker {
    docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker failed in $project ($LASTEXITCODE)" }
}
function Invoke-DrillCompose {
    Invoke-DrillDocker @compose @args
}
function New-DrillImages([string]$Source, [string]$Tag) {
    $dockerfile = Join-Path $Source 'backend/Dockerfile'
    Invoke-DrillDocker build --quiet -t "techpost-api:$Tag" -f $dockerfile --target base $Source
    Invoke-DrillDocker build --quiet -t "techpost-web:$Tag" --target web $Source
}
function Set-DrillRelease([string]$Tag, [string]$Mode) {
    $env:RELEASE = $Tag
    Write-Output "stage=$Mode release=$Tag"
    Invoke-DrillCompose up -d --wait --wait-timeout 120
    foreach ($service in @('api','web')) {
        $container = Invoke-DrillCompose ps -q $service
        $running = Invoke-DrillDocker inspect -f '{{.Image}}' $container
        $expected = Invoke-DrillDocker image inspect -f '{{.Id}}' "techpost-${service}:$Tag"
        if ($running -ne $expected) { throw "Unexpected $service image" }
    }
    Invoke-DrillCompose run --rm --no-deps -e DRILL=1 smoke $Mode
    Invoke-DrillCompose exec -T monitor python /ops/monitor.py check
}

Push-Location $root
$added = $false
$started = $false
try {
    $candidate = git rev-parse --short=12 HEAD
    if ($LASTEXITCODE -ne 0 -or !$candidate) { throw 'No Git revision' }
    if (git status --porcelain -- backend frontend nginx.conf Dockerfile tests/fixtures) {
        throw 'Commit application changes before testing a release'
    }
    git worktree add --quiet --detach $old $baseline
    if ($LASTEXITCODE -ne 0) { throw 'Fetch the baseline revision first' }
    $added = $true
    $baseTag = $baseline.Substring(0,12)
    New-DrillImages $old $baseTag
    New-DrillImages $root $candidate
    $env:OPS_DB_PASSWORD = Invoke-DrillDocker run --rm node:22-alpine node -p "require('crypto').randomBytes(24).toString('hex')"
    $env:OPS_DEMO_PASSWORD = Invoke-DrillDocker run --rm node:22-alpine node -p "require('crypto').randomBytes(24).toString('hex')"
    $env:BACKUP_KEEP = '2'
    $env:BACKUP_INTERVAL = '86400'
    $started = $true
    Set-DrillRelease $baseTag 'create'
    Invoke-DrillCompose exec -T backup sh /ops/archive.sh now
    Invoke-DrillCompose exec -T backup sh /ops/archive.sh verify
    Set-DrillRelease $candidate 'upgrade'
    Invoke-DrillCompose exec -T backup sh /ops/archive.sh now
    Invoke-DrillCompose exec -T backup sh /ops/archive.sh verify
    Set-DrillRelease $baseTag 'rollback'
    Invoke-DrillCompose exec -T backup sh /ops/archive.sh verify
    Invoke-DrillCompose exec -T backup sh /ops/check-archive.sh
    Invoke-DrillCompose stop redis
    $degraded = docker @compose exec -T monitor python /ops/monitor.py check
    if ($LASTEXITCODE -ne 1) { throw 'Missing Redis failure signal' }
    Write-Output $degraded
    $sample = $degraded | ConvertFrom-Json
    if ($sample.redis -ne $false -or !$sample.https_db -or $sample.ok -ne $false) {
        throw 'Unexpected monitor response'
    }
    Invoke-DrillCompose run --rm --no-deps smoke
    Invoke-DrillCompose up -d --wait redis
    Invoke-DrillCompose exec -T monitor python /ops/monitor.py check
    Write-Output 'TC-11 passed'
} finally {
    if ($started) { docker @compose down --volumes }
    foreach ($key in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previous[$key])
    }
    if ($added -and (Resolve-Path -LiteralPath $old).Path -eq [IO.Path]::GetFullPath($old) -and
        (git -C $old rev-parse HEAD) -eq $baseline -and !(git -C $old status --porcelain)) {
        git worktree remove $old
    }
    Pop-Location
}
