# Run from a checkout of the optimized version with an initialized local .env.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Baseline,
    [switch]$Smoke,
    [switch]$Control
)
$ErrorActionPreference = 'Stop'
$OutputEncoding = [Text.UTF8Encoding]::new($false)
$root = Split-Path -Parent $PSScriptRoot
$before = (Resolve-Path -LiteralPath $Baseline).Path
$runId = [guid]::NewGuid().ToString('N').Substring(0, 10)
$results = Join-Path $PSScriptRoot "runs/$runId"
$envPath = Join-Path $root '.env'
$oldScripts = $env:BENCH_SCRIPTS
$oldResults = $env:BENCH_RESULTS
if (!(Test-Path -LiteralPath $envPath)) { throw 'Initialize .env first' }
if ($before -eq $root) { throw 'Use a separate checkout for the baseline' }
[IO.Directory]::CreateDirectory($results) | Out-Null
Write-Host "Results in $results"

function Assert-BenchCommand {
    if ($LASTEXITCODE -ne 0) { throw "Docker returned $LASTEXITCODE" }
}

function Get-BenchArguments([string]$Source, [string]$Label) {
    $project = "techpost-benchmark-$runId-$Label"
    $base = Join-Path $Source 'compose.yaml'
    $bench = Join-Path $root 'compose.bench.yaml'
    return @('compose','-p',$project,'--env-file',$envPath,'-f',$base,'-f',$bench)
}
$psql = @('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U','maintenance','-d','maintenance')
function Initialize-Bench([string[]]$Compose, [string]$Label) {
    docker @Compose up -d --build --wait web
    Assert-BenchCommand
    Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot 'seed.sql') | docker @Compose @psql
    Assert-BenchCommand
    Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot 'plans.py') |
        docker @Compose exec -T api python - |
        Set-Content -Encoding utf8 (Join-Path $results "$Label-plans.txt")
    Assert-BenchCommand
}
function Invoke-BenchVersion([string[]]$Compose, [string]$Label) {
    docker @Compose @psql -Atc 'SELECT pg_stat_statements_reset();'
    Assert-BenchCommand
    $phase = if ($Smoke) { 'smoke' } else { $Label }
    docker @Compose run --rm --no-deps load node load.mjs $phase
    Assert-BenchCommand
    Get-Content -Raw -Encoding utf8 (Join-Path $PSScriptRoot 'stats.sql') |
        docker @Compose @psql -At -F '|' |
        Set-Content -Encoding utf8 (Join-Path $results "$Label-sql.txt")
    Assert-BenchCommand
}

$original = Get-BenchArguments $before 'before'
$optimized = Get-BenchArguments $root 'after'
try {
    $env:BENCH_SCRIPTS = $PSScriptRoot
    $env:BENCH_RESULTS = $results
    Initialize-Bench $original 'before'
    Initialize-Bench $optimized 'after'
    if ($Control) {
        Invoke-BenchVersion $original 'control-before-1'
        Invoke-BenchVersion $optimized 'control-after-1'
        Invoke-BenchVersion $optimized 'control-after-2'
        Invoke-BenchVersion $original 'control-before-2'
    } else {
        Invoke-BenchVersion $original 'before'
        Invoke-BenchVersion $optimized 'after'
        if (!$Smoke) {
            docker run --rm -v "${PSScriptRoot}:/bench:ro" -v "${results}:/bench/results:ro" node:22-alpine node /bench/compare.mjs
            Assert-BenchCommand
        }
    }
} finally {
    docker @original down
    docker @optimized down
    $env:BENCH_SCRIPTS = $oldScripts
    $env:BENCH_RESULTS = $oldResults
}
