# Sklavenitis local runner - the OFFICIAL scheduled path for this chain.
# (ASCII only: Windows PowerShell 5.1 parses BOM-less UTF-8 as ANSI.)
#
# sklavenitis.gr (Akamai) 403s GitHub/Vercel datacenter IPs, and as of
# 2026-07-06 intermittently blocks even this machine's residential IP (blocks
# have rotated on/off since June). Owner chose the free local path over a paid
# proxy, so a Windows Scheduled Task runs this wrapper:
#   - Sklavenitis Offers   daily 01:30 + catch-up 14:00 local  -> -Job offers
#   - Sklavenitis Catalog  daily 03:00 + catch-up 14:40 local  -> -Job catalog (catalog + image mirror
#     + photo barcodes, 2026-12-19)
#     (weekly until 2026-11-23; daily so regular prices are never a week old)
#   The catch-up runs do nothing when that day's run already succeeded
#   (logs\sklavenitis\last-ok-<job>.txt). StartWhenAvailable: a laptop that
#   was asleep/off at the trigger runs it as soon as it is back (2026-12-18).
#   The laptop only has to be ASLEEP and on the charger at night (wake timers
#   are enabled on AC power only), not switched on.
#   2026-12-21: a closed lid or an empty battery still freezes a run (the
#   keep-awake below only stops IDLE sleep); the tasks are set to
#   StopExisting so a frozen run never blocks the next one.
# Registration: scripts\windows\register-sklavenitis-tasks.ps1 (run once).
#
# Behavior on a 403 night: the adapter fails fast and this wrapper retries up
# to 4 times, an hour apart (see the loop below); then it exits non-zero, Task
# Scheduler records the failure, and the admin health tab alarms via
# EXPECTED_FEEDS (48h window) if no healthy run lands two nights straight.
# Moving off this PC entirely = a paid Greek proxy (GitHub issue #3).
#
# Logs: <repo>\logs\sklavenitis\YYYYMMDD-HHmm-<job>.log (pruned after 45 days).

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('offers', 'catalog', 'check')]
  [string]$Job
)
# -Job check: prepares the published copy and reads one page of offers. Writes nothing.

$ErrorActionPreference = 'Continue'
$Repo = 'C:\Users\Work\prosforespantou-next'
$Node = 'C:\Program Files\nodejs\node.exe'
# These jobs write to the live database, so they run the PUBLISHED code (main on
# GitHub) from a copy of its own. $Repo may hold work in progress: on 2026-12-24
# the next night's run would have imported with code nobody had approved yet.
# node_modules in the copy is a link to the one here. Before deleting the copy by
# hand, remove the link first: cmd /c rmdir <copy>\node_modules
$Live = Join-Path $Repo '.local-scratch\published'

Set-Location $Repo
$logDir = Join-Path $Repo 'logs\sklavenitis'
if (-not (Test-Path $logDir)) { New-Item -ItemType Directory -Force $logDir | Out-Null }

# Already done today (the night run, or an earlier catch-up)? Then the
# afternoon catch-up trigger has nothing to do.
$okFile = Join-Path $logDir ("last-ok-{0}.txt" -f $Job)
$today = Get-Date -Format 'yyyy-MM-dd'
if ($Job -ne 'check' -and (Test-Path $okFile) -and ((Get-Content $okFile -TotalCount 1) -eq $today)) { exit 0 }

$log = Join-Path $logDir ("{0}-{1}.log" -f (Get-Date -Format 'yyyyMMdd-HHmm'), $Job)

# Keep Windows awake for the whole run, retry waits included (2026-12-18). A
# laptop woken by the task's timer goes back to sleep after ~2 idle minutes,
# so on 12-17 the 60-min wait after a 403 never ended: attempts 2-4 never ran.
Add-Type -Namespace Prosfores -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
$ES_CONTINUOUS = [uint32]2147483648
$ES_SYSTEM_REQUIRED = [uint32]1
[void][Prosfores.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED)

# cmd.exe handles the >> redirection so PowerShell 5.1 never wraps the node
# process's stderr into NativeCommandError records (scrapers log progress there).
function Invoke-Step([string]$Label, [string]$CommandLine) {
  Add-Content -Path $log -Value ("== {0} - {1} ==" -f (Get-Date -Format 'u'), $Label)
  cmd /c "$CommandLine >> `"$log`" 2>&1"
  $code = $LASTEXITCODE
  Add-Content -Path $log -Value ("== {0} - {1} exit {2} ==" -f (Get-Date -Format 'u'), $Label, $code)
  return $code
}

# The copy as main is now; without a connection, as the last run left it.
function Update-PublishedCopy {
  $git = { param($arguments) cmd /c "git $arguments >> `"$log`" 2>&1"; return $LASTEXITCODE }
  [void](& $git "-C `"$Repo`" fetch -q origin main")
  if (Test-Path (Join-Path $Live '.git')) {
    $code = & $git "-C `"$Live`" checkout -q --detach --force origin/main"
  } else {
    $code = & $git "-C `"$Repo`" worktree add --force --detach `"$Live`" origin/main"
  }
  $modules = Join-Path $Live 'node_modules'
  if ((Test-Path $Live) -and -not (Test-Path $modules)) {
    [void](New-Item -ItemType Junction -Path $modules -Target (Join-Path $Repo 'node_modules'))
  }
  foreach ($name in '.env', '.env.local') {
    $from = Join-Path $Repo $name
    if ((Test-Path $Live) -and (Test-Path $from)) { Copy-Item $from (Join-Path $Live $name) -Force }
  }
  $version = (& git -C $Live log -1 --format=%h 2>$null)
  Add-Content -Path $log -Value ("== {0} - published version {1} (git exit {2}) ==" -f (Get-Date -Format 'u'), $version, $code)
  return (Test-Path (Join-Path $modules 'dotenv')) -and (Test-Path (Join-Path $Live 'src\scripts\adapters\sklavenitis.mjs')) -and (Test-Path (Join-Path $Live '.env.local'))
}

function Invoke-Job {
  if ($Job -eq 'check') {
    return (Invoke-Step 'one page, nothing written' "set DRY_RUN=1&& set LIMIT=24&& set MAX_PAGES=1&& set ALLOW_PARTIAL_DRY_RUN=1&& `"$Node`" src\scripts\adapters\sklavenitis.mjs")
  }
  if ($Job -eq 'offers') {
    # Adapter loads .env/.env.local itself (dotenv); mirrors offer images inline.
    return (Invoke-Step 'offers adapter' "`"$Node`" src\scripts\adapters\sklavenitis.mjs")
  }
  $code = Invoke-Step 'full catalog' "`"$Node`" src\scripts\sklavenitis-catalog.mjs"
  # Catalog-image mirror rides along; worst exit code wins.
  $mirror = Invoke-Step 'catalog image mirror' "set CHAIN=sklavenitis&& `"$Node`" src\scripts\mirror-catalog.mjs"
  if ($mirror -ne 0 -and $code -eq 0) { $code = $mirror }
  return $code
}

# Retry inside the wrapper (2026-11-27). Task Scheduler's RestartCount only
# covers a task that fails to START, not a script that exits non-zero, so a
# 403 (this PC not on a Greek connection, e.g. a VPN; 11-26 09:09) used to
# wait a whole day. Now: up to 4 attempts, 60 min apart, inside the task's
# 6 h ExecutionTimeLimit (offers ~10 min, catalog ~25 min per attempt).
$MaxAttempts = if ($Job -eq 'check') { 1 } else { 4 }
$RetryMinutes = 60

# Sklavenitis lets in Greek connections only. With a VPN on, this PC looks like
# it is in another country and every request is refused (seen
# 2026-12-22). So ask our own image host (Cloudflare) which country we appear
# in, and wait for a Greek connection instead of knocking. An unknown answer
# does not block the run, no connection at all does: woken from sleep on
# 2026-12-26, the laptop had no Wi-Fi for its first seconds, so the first
# attempt failed at once and the next one was an hour away.
$WaitUntil = (Get-Date).AddMinutes(270)
$WaitMinutes = 10
function Get-Country {
  $trace = (& curl.exe -s -m 15 'https://images.prosforespantou.gr/cdn-cgi/trace') -join "`n"
  if ($trace -match '(?m)^loc=([A-Z]{2})') { return $Matches[1] }
  # Our own host may be down: only when Windows' test page is silent too are we offline.
  $answer = & curl.exe -s -m 15 -o NUL -w '%{http_code}' 'http://www.msftconnecttest.com/connecttest.txt'
  if ($answer -eq '000') { return 'offline' }
  return ''
}
function Wait-GreekConnection {
  while ($true) {
    $country = Get-Country
    if ($country -eq 'GR' -or $country -eq '') { return $true }
    if ($country -eq 'offline' -and (Get-Date) -lt $WaitUntil) {
      Add-Content -Path $log -Value ("== {0} - no internet yet, checking again in 1 min ==" -f (Get-Date -Format 'u'))
      Start-Sleep -Seconds 60
      continue
    }
    if ((Get-Date) -ge $WaitUntil) {
      Add-Content -Path $log -Value ("== {0} - still not a Greek connection ({1}), gave up: turn the VPN off ==" -f (Get-Date -Format 'u'), $country)
      return $false
    }
    Add-Content -Path $log -Value ("== {0} - this PC appears to be in {1} (VPN on?), checking again in {2} min ==" -f (Get-Date -Format 'u'), $country, $WaitMinutes)
    Start-Sleep -Seconds ($WaitMinutes * 60)
  }
}

# Before the published copy is brought up to date: that needs the connection too.
if (-not (Wait-GreekConnection)) { exit 1 }
if (-not (Update-PublishedCopy)) {
  Add-Content -Path $log -Value ("== {0} - no published copy to run from, nothing was imported ==" -f (Get-Date -Format 'u'))
  exit 1
}
Set-Location $Live
# What the photo step remembers stays beside the logs, not in the copy.
$env:STATE_FILE = Join-Path $logDir 'photo-state.json'
$env:REVIEW_FILE = Join-Path $logDir 'photo-review.json'

$exit = 0
for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
  if (-not (Wait-GreekConnection)) { $exit = 1; break }
  Add-Content -Path $log -Value ("== {0} - attempt {1} of {2} ==" -f (Get-Date -Format 'u'), $attempt, $MaxAttempts)
  $exit = Invoke-Job
  if ($exit -eq 0) { if ($Job -ne 'check') { Set-Content -Path $okFile -Value $today }; break }
  if ($attempt -lt $MaxAttempts) {
    Add-Content -Path $log -Value ("== {0} - failed (exit {1}), next attempt in {2} min ==" -f (Get-Date -Format 'u'), $exit, $RetryMinutes)
    Start-Sleep -Seconds ($RetryMinutes * 60)
  }
}

# Barcodes from Sklavenitis' own product photos (2026-12-19, owner: every item
# must carry its real barcode). After a good catalog night only (a failed one
# means the site is refusing this PC). Its own budget: about 2 h, up to 4500
# photos, read in memory and dropped; it stops at the first 403/429. Its exit
# code never fails the catalog job. State: logs\sklavenitis\photo-state.json.
if ($Job -eq 'catalog' -and $exit -eq 0) {
  [void](Invoke-Step 'photo barcodes' "`"$Node`" src\scripts\sklavenitis-photo-barcodes.mjs")
}

# Prune logs older than 45 days so the folder cannot grow unbounded.
Get-ChildItem $logDir -Filter '*.log' |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-45) } |
  Remove-Item -Force -ErrorAction SilentlyContinue

[void][Prosfores.Power]::SetThreadExecutionState($ES_CONTINUOUS)
exit $exit
