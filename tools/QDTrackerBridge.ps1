<#
Queen's Domain tracker bridge: feeds PopTracker (UAT protocol, ws://localhost:65399) from a standalone seed.

  - reads the seed the game mod uses (data\seed.json),
  - follows QDRouteLink's / QDRando's check log (data\pickups.jsonl),
  - serves the variables goal, akunra, items (item ids received, in order) and checked (location ids).

Run "QD Tracker Bridge.cmd" (or: powershell -ExecutionPolicy Bypass -File tools\QDTrackerBridge.ps1), then load
the Queen's Domain pack in PopTracker: it connects by itself (the UAT indicator turns green).

Only log lines written after the seed was installed count (seed.json's modification time). Use -Since to change
that, e.g. -Since 2026-12-02T20:15:00Z after reloading an older save. Archipelago games don't need this bridge.
#>
param(
    [string]$DataDir = "",
    [int]$Port = 65399,
    [string]$Since = ""
)
$ErrorActionPreference = "Stop"
# the folder the game mods use: Desktop\QDRoute\data when it holds a .keep file (development), else %LOCALAPPDATA%\QDRoute
if (-not $DataDir) {
    $dev = Join-Path $env:USERPROFILE "Desktop\QDRoute\data"
    $DataDir = if (Test-Path (Join-Path $dev ".keep")) { $dev } else { Join-Path $env:LOCALAPPDATA "QDRoute" }
}
$seedPath = Join-Path $DataDir "seed.json"
$logPath = Join-Path $DataDir "pickups.jsonl"

function Say($msg) { Write-Host ("[{0}] {1}" -f (Get-Date -Format "HH:mm:ss"), $msg) }

# ------------------------------------------------------------------ seed and matching (same rules as client.py)
$script:seedStamp = $null
function Load-Seed {
    $raw = [IO.File]::ReadAllText($seedPath)
    $script:seed = $raw | ConvertFrom-Json
    $script:seedStamp = (Get-Item $seedPath).LastWriteTimeUtc
    $script:sinceUtc = if ($Since) { $Since } else { $script:seedStamp.ToString("yyyy-MM-dd'T'HH':'mm':'ss'Z'", [Globalization.CultureInfo]::InvariantCulture) }
    $script:byKey = @{}       # actor key -> list of groups; a group = @{ base; ids } (one physical spot)
    $script:itemOf = @{}      # location id -> item id
    foreach ($p in $script:seed.placements) {
        if ($null -eq $p.location) { continue }
        $id = [int64]$p.location
        if ($p.item -and $null -ne $p.item.id) { $script:itemOf[$id] = [int64]$p.item.id }
        $actors = @()
        if ($p.actors) { $actors = @($p.actors) } elseif ($p.game -and $p.game.actors) { $actors = @($p.game.actors) }
        if ($p.game -and $p.game.shopKey) { $actors += "shop/{0}#{1}" -f $p.game.shopKey, $(if ($p.game.index) { $p.game.index } else { 1 }) }
        $base = ([string]$p.key).Split("#")[0]
        foreach ($a in ($actors | Select-Object -Unique)) {
            if (-not $script:byKey.ContainsKey($a)) { $script:byKey[$a] = New-Object System.Collections.ArrayList }
            $groups = $script:byKey[$a]
            if ($groups.Count -gt 0 -and $groups[$groups.Count - 1].base -eq $base) { [void]$groups[$groups.Count - 1].ids.Add($id) }
            else { $g = @{ base = $base; ids = New-Object System.Collections.ArrayList }; [void]$g.ids.Add($id); [void]$groups.Add($g) }
        }
    }
    $script:checked = New-Object 'System.Collections.Generic.HashSet[int64]'
    $script:checkedList = New-Object System.Collections.ArrayList
    $script:items = New-Object System.Collections.ArrayList
    foreach ($it in @($script:seed.start_inventory)) { if ($it -and $null -ne $it.id) { [void]$script:items.Add([int64]$it.id) } }
    $script:logOffset = 0
    $script:partial = ""
    $script:goal = [string]$script:seed.goal
    $script:akunra = if ($script:seed.options -and $script:seed.options.akunra) { [string]$script:seed.options.akunra } else { "altar" }
    $script:logic = if ($script:seed.options -and $script:seed.options.logic) { [string]$script:seed.options.logic } else { "standard" }
    $script:combat = if ($script:seed.options -and $script:seed.options.combat_logic) { [string]$script:seed.options.combat_logic } else { "normal" }
    Say ("seed {0}: {1} placements, goal {2}; counting checks logged since {3}" -f $script:seed.seed, @($script:seed.placements).Count, $script:goal, $script:sinceUtc)
}

# runtime copies of placed pickups, logged under their class: Knight Ekonta hands you a copy of his sword
$Aliases = @{ "spawn/Knight_RustySwordPickup_C" = "100_GR/Knight_RustySwordPickup_2"; "spawn/TridentKey_02_BP_C" = "evolve/TridentKeyTrident_Item"; "spawn/JarHammerTreasure_Pickup_C" = "evolve/JarHammer_Item" }

function Match-Line($line) {
    if ($line.kind -eq "npcreward-offered") { return $false }
    $level = [string]$line.level; $actor = [string]$line.actor
    $key = if ($level -eq "spawn") { "spawn/" + $(if ($line.class) { $line.class } else { $actor }) } else { "$level/$actor" }
    if ($Aliases.ContainsKey($key)) { $key = $Aliases[$key] }
    $groups = $script:byKey[$key]
    if (-not $groups) { return $false }
    foreach ($g in $groups) {
        $open = $false
        foreach ($id in $g.ids) { if (-not $script:checked.Contains($id)) { $open = $true } }
        if ($open) {
            foreach ($id in $g.ids) {
                if ($script:checked.Add($id)) {
                    [void]$script:checkedList.Add($id)
                    if ($script:itemOf.ContainsKey($id)) { [void]$script:items.Add($script:itemOf[$id]) }
                }
            }
            return $true
        }
    }
    return $false
}

# read what was appended to pickups.jsonl since last time; true when anything changed
function Read-Log {
    if (-not (Test-Path $logPath)) { return $false }
    $fs = [IO.File]::Open($logPath, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    try {
        if ($fs.Length -lt $script:logOffset) { $script:logOffset = 0 }   # the file was replaced
        if ($fs.Length -eq $script:logOffset) { return $false }
        [void]$fs.Seek($script:logOffset, [IO.SeekOrigin]::Begin)
        $buf = New-Object byte[] ($fs.Length - $script:logOffset)
        $n = $fs.Read($buf, 0, $buf.Length)
        $script:logOffset += $n
    } finally { $fs.Close() }
    $text = $script:partial + [Text.Encoding]::UTF8.GetString($buf, 0, $n)
    $lines = $text -split "`n"
    $script:partial = $lines[$lines.Count - 1]        # a line still being written
    $changed = $false
    for ($i = 0; $i -lt $lines.Count - 1; $i++) {
        $l = $lines[$i].Trim()
        if (-not $l) { continue }
        try { $o = $l | ConvertFrom-Json } catch { continue }
        if ([string]$o.utc -lt $script:sinceUtc) { continue }
        if (Match-Line $o) { $changed = $true }
    }
    return $changed
}

# ------------------------------------------------------------------ UAT over websocket
function Json-Str($s) { '"' + ([string]$s).Replace('\', '\\').Replace('"', '\"') + '"' }
function Vars-Packet {
    $items = "[" + (($script:items | ForEach-Object { [string]$_ }) -join ",") + "]"
    $checked = "[" + (($script:checkedList | ForEach-Object { [string]$_ }) -join ",") + "]"
    '[{"cmd":"Var","name":"goal","value":' + (Json-Str $script:goal) + '},' +
     '{"cmd":"Var","name":"akunra","value":' + (Json-Str $script:akunra) + '},' +
     '{"cmd":"Var","name":"logic","value":' + (Json-Str $script:logic) + '},' +
     '{"cmd":"Var","name":"combat","value":' + (Json-Str $script:combat) + '},' +
     '{"cmd":"Var","name":"items","value":' + $items + '},' +
     '{"cmd":"Var","name":"checked","value":' + $checked + '}]'
}
function Send-Text($c, $text) {
    $bytes = [Text.Encoding]::UTF8.GetBytes($text)
    $seg = New-Object 'System.ArraySegment[byte]' -ArgumentList @(, $bytes)
    $c.ws.SendAsync($seg, [Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
}

Load-Seed
[void](Read-Log)
Say ("{0} checks so far, {1} items" -f $script:checkedList.Count, $script:items.Count)

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Say "waiting for PopTracker on ws://localhost:$Port (Ctrl+C to stop)"
$clients = New-Object System.Collections.ArrayList
$ctxTask = $listener.GetContextAsync()
$lastPoll = [DateTime]::MinValue

try {
    while ($true) {
        # new connections
        if ($ctxTask.IsCompleted) {
            $ctx = $ctxTask.Result
            try {
            if ($ctx.Request.IsWebSocketRequest) {
                # PowerShell turns $null into "" for a string parameter, which the API rejects: [NullString]::Value is a real null.
                # If the client asks for a subprotocol, accept the first one it offers.
                $asked = $ctx.Request.Headers["Sec-WebSocket-Protocol"]
                if ($asked) { $wsc = $ctx.AcceptWebSocketAsync($asked.Split(",")[0].Trim()).GetAwaiter().GetResult() }
                else { $wsc = $ctx.AcceptWebSocketAsync([NullString]::Value).GetAwaiter().GetResult() }
                $c = @{ ws = $wsc.WebSocket; buf = (New-Object byte[] 65536); recv = $null; text = "" }
                Send-Text $c ('[{"cmd":"Info","protocol":0,"name":"Queen''s Domain","version":"0.1.0","features":[]}]')
                [void]$clients.Add($c)
                Say "PopTracker connected"
            } else { $ctx.Response.StatusCode = 426; $ctx.Response.Close() }
            } catch { Say ("connection failed: " + $_.Exception.Message) }
            $ctxTask = $listener.GetContextAsync()
        }
        # messages from the clients (Sync)
        foreach ($c in @($clients)) {
            try {
                if ($c.ws.State -ne [Net.WebSockets.WebSocketState]::Open) { [void]$clients.Remove($c); Say "PopTracker disconnected"; continue }
                if ($null -eq $c.recv) {
                    $seg = New-Object 'System.ArraySegment[byte]' -ArgumentList @(, $c.buf)
                    $c.recv = $c.ws.ReceiveAsync($seg, [Threading.CancellationToken]::None)
                }
                if ($c.recv.IsCompleted) {
                    $r = $c.recv.Result; $c.recv = $null
                    if ($r.MessageType -eq [Net.WebSockets.WebSocketMessageType]::Close) { [void]$clients.Remove($c); Say "PopTracker disconnected"; continue }
                    $c.text += [Text.Encoding]::UTF8.GetString($c.buf, 0, $r.Count)
                    if ($r.EndOfMessage) {
                        $msg = $c.text; $c.text = ""
                        if ($msg -match '"Sync"') { Send-Text $c (Vars-Packet) }
                        elseif ($msg -match '"cmd"') {
                            Send-Text $c '[{"cmd":"ErrorReply","name":"unknown","reason":"unknown cmd"}]'
                        }
                    }
                }
            } catch { [void]$clients.Remove($c); Say ("PopTracker connection dropped: " + $_.Exception.Message) }
        }
        # the game's log and the seed, twice a second
        if (([DateTime]::UtcNow - $lastPoll).TotalMilliseconds -ge 500) {
            $lastPoll = [DateTime]::UtcNow
            $changed = $false
            if ((Get-Item $seedPath).LastWriteTimeUtc -ne $script:seedStamp) { Load-Seed; [void](Read-Log); $changed = $true }
            elseif (Read-Log) { $changed = $true }
            if ($changed) {
                Say ("{0} checks, {1} items" -f $script:checkedList.Count, $script:items.Count)
                $packet = Vars-Packet
                foreach ($c in @($clients)) { try { Send-Text $c $packet } catch { [void]$clients.Remove($c) } }
            }
        }
        Start-Sleep -Milliseconds 100
    }
} finally {
    $listener.Stop()
}
