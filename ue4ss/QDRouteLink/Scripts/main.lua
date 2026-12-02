-- QDRouteLink — UE4SS Lua mod for Queen's Domain.
-- Feeds the QD Route overlay and records your runs.
--
--   %LOCALAPPDATA%\QDRoute\live.json   overwritten ~10x/second: position, camera yaw/pitch
--   %LOCALAPPDATA%\QDRoute\trace.csv   appended: one row whenever you move > 0.5 m (or every 2 s)
--   %LOCALAPPDATA%\QDRoute\pickups.jsonl appended: one line per pickup, chest opened, secret door opened, kill,
--                                        weapon evolve or NPC reward. Lines carry the location's save GUID when it has one
--                                        ("guid"), "spawned":true for runtime-spawned items, and for NPC rewards the NPC's
--                                        reward counter name ("counter"). Locations are identified by the actor, never the item.
--
-- Keys (in game):  F7 = print your position to the UE4SS console/log
--                  F8 = drop a "mark" row into trace.csv (use it to flag spots while playing)
--
-- Units are Unreal world units (cm), the same space as the atlas data.

local LIVE_MS     = 200     -- live.json update interval
local HEARTBEAT_S = 1       -- rewrite live.json at least this often even when nothing changed
local MOVE_CM     = 50      -- trace row when you've moved this far...
local IDLE_SEC    = 2       -- ...or this long has passed

local function pickDataDir()
    -- Prefer Desktop\QDRoute\data when it exists, else %LOCALAPPDATA%\QDRoute.
    local up = os.getenv("USERPROFILE")
    if up then
        local d = up .. "\\Desktop\\QDRoute\\data\\"
        local f = io.open(d .. ".keep", "r")
        if f then f:close() return d end
    end
    return (os.getenv("LOCALAPPDATA") or ".") .. "\\QDRoute\\"
end
local dir = pickDataDir()
local livePath, tracePath = dir .. "live.json", dir .. "trace.csv"
local pickupsPath = dir .. "pickups.jsonl"

local function log(msg) print("[QDRouteLink] " .. tostring(msg) .. "\n") end

local function ensureDir()
    local f = io.open(livePath, "a")
    if f then f:close() return true end
    os.execute('mkdir "' .. dir .. '" >nul 2>nul')
    f = io.open(livePath, "a")
    if f then f:close() return true end
    log("cannot write to " .. dir)
    return false
end

local ok = ensureDir()
local session = os.date("!%Y%m%dT%H%M%SZ")
local seq, lastX, lastY, lastZ, lastTraceClock = 0, nil, nil, nil, -1e9
local warnedNoPawn = false
local lastKey, lastWrite = "", 0

local function newTraceHeaderIfNeeded()
    local f = io.open(tracePath, "r")
    if f then f:close() return end
    f = io.open(tracePath, "w")
    if f then f:write("utc,session,clock_s,x,y,z,yaw,pitch,kind\n") f:close() end
end
if ok then newTraceHeaderIfNeeded() end

-- Returns x, y, z, yaw, pitch or nil.
local cachedPC, nextPCLookup = nil, 0
local function getPC()
    if cachedPC and cachedPC:IsValid() and cachedPC.Pawn and cachedPC.Pawn:IsValid() then return cachedPC end
    local now = os.time()
    if now < nextPCLookup then return nil end   -- don't search the object array every tick
    nextPCLookup = now + 2
    -- FindFirstOf can return a stale controller from the menu world; pick the one that's
    -- attached to the local player and actually possesses a pawn.
    cachedPC = nil
    for _, pc in ipairs(FindAllOf("PlayerController") or {}) do
        if pc:IsValid() and pc.Pawn and pc.Pawn:IsValid() then
            local lp = pc.Player
            if lp and lp:IsValid() then cachedPC = pc break end
            cachedPC = cachedPC or pc
        end
    end
    return cachedPC
end

local function sample()
    local pc = getPC()
    if not pc then return nil end
    local pawn = pc.Pawn
    if not pawn or not pawn:IsValid() then
        if not warnedNoPawn then log("no player pawn yet (main menu or loading)") warnedNoPawn = true end
        return nil
    end
    warnedNoPawn = false
    local loc = pawn:K2_GetActorLocation()
    local yaw, pitch = 0, 0
    local cam = pc.PlayerCameraManager
    if cam and cam:IsValid() then
        local r = cam:GetCameraRotation()
        yaw, pitch = r.Yaw, r.Pitch
    else
        local r = pc:GetControlRotation()
        yaw, pitch = r.Yaw, r.Pitch
    end
    return loc.X, loc.Y, loc.Z, yaw, pitch
end

local function appendTrace(x, y, z, yaw, pitch, kind)
    local f = io.open(tracePath, "a")
    if not f then return end
    f:write(string.format("%s,%s,%.2f,%.0f,%.0f,%.0f,%.1f,%.1f,%s\n",
        os.date("!%Y-%m-%dT%H:%M:%SZ"), session, os.clock(), x, y, z, yaw, pitch, kind))
    f:close()
end

local function tick()
    local x, y, z, yaw, pitch = sample()
    if not x then return end
    local now = os.time()
    local key = string.format("%.0f,%.0f,%.0f,%.0f", x, y, z, yaw)
    if key == lastKey and (now - lastWrite) < HEARTBEAT_S then return end
    lastKey, lastWrite = key, now
    seq = seq + 1
    local f = io.open(livePath, "w")
    if f then
        f:write(string.format('{"seq":%d,"session":"%s","clock":%.2f,"x":%.1f,"y":%.1f,"z":%.1f,"yaw":%.2f,"pitch":%.2f}',
            seq, session, os.clock(), x, y, z, yaw, pitch))
        f:close()
    end
    local clk = os.clock()
    local moved = (not lastX) or (((x - lastX) ^ 2 + (y - lastY) ^ 2 + (z - lastZ) ^ 2) >= MOVE_CM * MOVE_CM)
    if moved or (clk - lastTraceClock) >= IDLE_SEC then
        appendTrace(x, y, z, yaw, pitch, moved and "move" or "idle")
        lastX, lastY, lastZ, lastTraceClock = x, y, z, clk
    end
end

if ok then
    LoopAsync(LIVE_MS, function()
        ExecuteInGameThread(function()
            local good, err = pcall(tick)
            if not good then log("tick error: " .. tostring(err)) end
        end)
        return false -- keep looping
    end)

    RegisterKeyBind(Key.F7, function()
        ExecuteInGameThread(function()
            local x, y, z, yaw = sample()
            if x then log(string.format("pos X=%.0f Y=%.0f Z=%.0f yaw=%.1f", x, y, z, yaw)) else log("no position yet") end
        end)
    end)

    RegisterKeyBind(Key.F8, function()
        ExecuteInGameThread(function()
            local x, y, z, yaw, pitch = sample()
            if x then appendTrace(x, y, z, yaw, pitch, "mark") log("mark saved") end
        end)
    end)

    -- Collection detection: append one line to pickups.jsonl when the game collects/opens something.
    -- Only functions that return nothing are hooked (hooks on value-returning functions corrupt them).
    -- The classes are Blueprints that load with the first level, so keep trying until each exists.
    local WATCH = {
        { fn = "/Game/Blueprints/ItemPickup_Base.ItemPickup_Base_C:Pickup", kind = "pickup" },
        { fn = "/Game/Props/Chest_00/Chest.Chest_C:Open", kind = "chest" },
        -- Activate(ActivateByLoad, ActorThatTriggered): skip re-activations replayed from the save on load
        -- Walls needing several switches (ActivationCountRequirement > 1, e.g. the 4 god-rune walls) call Activate once per
        -- switch; those are reported by FinishOpenRumble when they really open, so skip them here.
        { fn = "/Game/Blueprints/SecretWall.SecretWall_C:Activate", kind = "secret", skip = function(byLoad, selfp)
            if byLoad and byLoad:get() == true then return true end
            local multi = false
            pcall(function() local w = selfp:get(); local n = w.ActivationCountRequirement; if n and n > 1 then multi = true end end)
            return multi end },
        -- Kill(NoRewards, SupressDeathSound): report the enemy's SPAWNER, which is what one-time-enemy stops are keyed on.
        -- Skip kills without rewards (scripted removals).
        -- Walls opened by the player (not by a switch) never call Activate; FinishOpenRumble (no params,
        -- no return value) fires when the opening animation ends. Replaces the 1.5 s polling loop, which was
        -- the prime suspect for the 2026-11-27 crash at startup.
        { fn = "/Game/Blueprints/SecretWall.SecretWall_C:FinishOpenRumble", kind = "secret", optional = true },
        { fn = "/Game/Enemies/EnemyBase.EnemyBase_C:Kill", kind = "kill",
          skip = function(noRewards) return noRewards and noRewards:get() == true end,
          subject = function(a) local s = a.OwningSpawner; if s and s:IsValid() then return s end end },
        -- Gem pedestals (Endu, Wind Gems) override Pickup, so the base-class hook never sees them. Optional: may not exist.
        { fn = "/Game/Items/Upgrades/SharedContent/Gem_Pedestal_Base_BP.Gem_Pedestal_Base_BP_C:Pickup", kind = "pickup", optional = true },
        -- Weapon evolution / break at max level: PlayerStatsAndUtils "DoEvo Weapon Swap"(Item = the weapon that evolves).
        -- Reported as level "evolve", actor = that weapon's item asset (e.g. Rusted_Great_MorningStar_Item); MASTER stops carry it.
        { fn = "/Game/Player/PlayerStatsAndUtils.PlayerStatsAndUtils_C:DoEvo Weapon Swap", kind = "evolve", optional = true,
          fromParam = true, level = "evolve" },
        -- Location detection, whatever the item (randomizer): classes that override Pickup without calling the base
        -- class (food, meal tickets, treasures, coins, mementos, special weapons...). The same pickup may fire both a
        -- base and an override hook; report() drops repeats of one actor within a few seconds.
        { fn = "/Game/Items/Upgrades/SharedContent/Food_Pickup_Base.Food_Pickup_Base_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Upgrades/SharedContent/Food_Pedestal_Base.Food_Pedestal_Base_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/KeyItems/Mealticket/mealticket_BP.mealticket_BP_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Treasure/Shared/TreasurePickup_Base.TreasurePickup_Base_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Treasure/GoldCrab/GoldCrab_Pickup.GoldCrab_Pickup_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Treasure/Coins/CoinBag_ItemBP.CoinBag_ItemBP_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Treasure/Coins/Coin_Item_BP.Coin_Item_BP_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/KeyItems/Memento_Content/Memento_Pickup_Base.Memento_Pickup_Base_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/KeyItems/KingSword_Remnant/KingSword_Remnant_BP.KingSword_Remnant_BP_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Weapons/BoBlade/B0Blade_Pickup.B0Blade_Pickup_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Weapons/FlyingSword/FlyingSwordPedestal.FlyingSwordPedestal_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Weapons/GhostSpear/GhostSpear_Pickup.GhostSpear_Pickup_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Weapons/RustedSword/SHop/RustySword_Shop_Pickup.RustySword_Shop_Pickup_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/Items/Weapons/Torch/COL_1Ruin_Torch_Blueprint.COL_1Ruin_Torch_Blueprint_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/NPCs/Knight/Knight_Ekonta/Knight_RustySwordPickup.Knight_RustySwordPickup_C:Pickup", kind = "pickup", optional = true },
        { fn = "/Game/RuinsLevel/AquaRuins/AQR_KeyRecepticle_BP.AQR_KeyRecepticle_BP_C:Pickup", kind = "pickup", optional = true },
        -- Key and lever doors (Door_Base: vault doors, seal-breaker doors, castle doors...): report a door when its
        -- opening animation finishes, so vault entrances count as locations.
        { fn = "/Game/Blueprints/Door_Base.Door_Base_C:FinishOpenRumble", kind = "door", optional = true },
        -- Vault doors (SecretZoneDoor_BP: Blood/Jade/Velvet) open through their own key montage, not FinishOpenRumble.
        { fn = "/Game/RuinsLevel/SecretZones/SecretZoneDoor/SecretZoneDoor_BP.SecretZoneDoor_BP_C:OpenDoor", kind = "door", optional = true },
        -- Sipeha seals (8, Ending 2): breaking one calls Interact on the seal actor; report the seal itself.
        { fn = "/Game/RuinsLevel/Mausoleum/QueensGrave/PTSeal_SipehaRune_BP.PTSeal_SipehaRune_BP_C:Interact", kind = "seal", optional = true },
        -- NPC and boss rewards (NPC_MultiReward_Base and its DummyNPC children): the location is the NPC's reward slot,
        -- not the item. SetUpReward spawns the next reward; PickupCurrentReward fires when you take it.
        { fn = "/Game/NPCs/NPC_MultiReward_Base.NPC_MultiReward_Base_C:SetUpReward", kind = "npcreward-offered", optional = true, npc = true, level = "npcoffer" },
        { fn = "/Game/NPCs/NPC_MultiReward_Base.NPC_MultiReward_Base_C:PickupCurrentReward", kind = "npcreward", optional = true, npc = true },
        { fn = "/Game/Enemies/Dragon/Dragon_ROS/Dragon_ROS_DummyNPC.Dragon_ROS_DummyNPC_C:PickupCurrentReward", kind = "npcreward", optional = true, npc = true },
        { fn = "/Game/Enemies/FishWifeEvil/Fishwife_Evil_DummyNPC.Fishwife_Evil_DummyNPC_C:PickupCurrentReward", kind = "npcreward", optional = true, npc = true },
        { fn = "/Game/Enemies/Necronomicon/Necronomicon_DummyNPC.Necronomicon_DummyNPC_C:PickupCurrentReward", kind = "npcreward", optional = true, npc = true },
    }
    local function jsonStr(v) return '"' .. tostring(v):gsub('\\', '\\\\'):gsub('"', '\\"') .. '"' end
    local recent = {}
    local function hex32(v) return string.format("%08X", math.tointeger(v or 0) & 0xFFFFFFFF) end
    local function guidStr(G)
        local okg, g = pcall(function() return hex32(G.A) .. hex32(G.B) .. hex32(G.C) .. hex32(G.D) end)
        if okg and g and g ~= "00000000000000000000000000000000" then return g end
    end
    -- SavableActors keep their save GUID in "GUIDs" (TArray<FGuid>, first entry); a few classes use "GUID".
    local function guidOf(a)
        local g
        pcall(function()
            local arr = a.GUIDs
            local n = arr and arr:GetArrayNum() or 0
            if n > 0 then g = guidStr(arr[1]) end
        end)
        if not g then pcall(function() local G = a.GUID; if G then g = guidStr(G) end end) end
        return g
    end
    local function npcInfo(a, p1)
        local counter, arg = "", ""
        pcall(function() local n = a.RewardCountNamedData; if n then counter = n:ToString() end end)
        pcall(function() if p1 then local v = p1:get(); if type(v) == "number" or type(v) == "boolean" then arg = tostring(v) end end end)
        return counter, arg
    end
    local function report(kind, self, subject, fixedLevel, p1, isNpc)
        local ok2, err = pcall(function()
            local a = self:get()
            if subject then local okS, s = pcall(subject, a); if okS and s then a = s end end
            local full = a:GetFullName()
            local level = fixedLevel or full:match("/Maps/[^.]*%.([^:]+):") or full:match("/([^/.]+)%.[^/]*:") or "?"
            local actor = full:match("PersistentLevel%.([^%s]+)$") or full:match("([^.:%s]+)$") or "?"
            local cls = a:GetClass():GetFName():ToString()
            local dk = kind .. "|" .. level .. "|" .. actor
            local now = os.clock()
            if recent[dk] and now - recent[dk] < 3 then return end
            recent[dk] = now
            local x, y, z = sample()
            local more = ""
            local g = guidOf(a); if g then more = more .. ',"guid":' .. jsonStr(g) end
            if actor:match("^" .. cls:gsub("%p", "%%%0") .. "_%d+$") then more = more .. ',"spawned":true' end
            if isNpc then local c, v = npcInfo(a, p1); more = more .. ',"counter":' .. jsonStr(c) .. ',"arg":' .. jsonStr(v) end
            local line = string.format('{"utc":%s,"kind":%s,"level":%s,"actor":%s,"class":%s,"x":%.0f,"y":%.0f,"z":%.0f%s}\n',
                jsonStr(os.date("!%Y-%m-%dT%H:%M:%SZ")), jsonStr(kind), jsonStr(level), jsonStr(actor), jsonStr(cls), x or 0, y or 0, z or 0, more)
            -- Runtime-spawned rewards (NPC gifts, enemy drops) get generated names ("BookKey_00_Dragons_BP_C_2145499877").
            -- Report them a second time as level "spawn", actor = the class, so a route stop can name the class.
            local extra = ""
            -- A meal pedestal's food (class ...Upgrade_Pickup_C / ...UpgradePickup_C) is spawned with no owner, unlike the same
            -- classes handed out by Erma and Chef Gagi (owner = the NPC): logging it under its class ticked Erma's reward.
            local ownerless_food = false
            if cls:match("Upgrade_?Pickup_C$") then
                local okO, o = pcall(function() return a:GetOwner() end)
                ownerless_food = not (okO and o and o:IsValid())
            end
            if kind == "pickup" and actor:match("^" .. cls:gsub("%p", "%%%0") .. "_%d+$") and not cls:match("^mealticket") and not ownerless_food then
                extra = string.format('{"utc":%s,"kind":"pickup","level":"spawn","actor":%s,"class":%s,"x":%.0f,"y":%.0f,"z":%.0f}\n',
                    jsonStr(os.date("!%Y-%m-%dT%H:%M:%SZ")), jsonStr(cls), jsonStr(cls), x or 0, y or 0, z or 0)
            end
            local f = io.open(pickupsPath, "a")
            if f then f:write(line .. extra) f:close() end
            log(kind .. " " .. level .. "/" .. actor)
        end)
        if not ok2 then log(kind .. " hook error: " .. tostring(err)) end
    end
    local pending = #WATCH
    local tries = 0
    LoopAsync(2000, function()
        tries = tries + 1
        -- Blueprint classes load with the first level that uses them (food, coins, NPCs...), so keep looking for the
        -- optional ones all session; after the first ~10 minutes only every 5th tick (10 s).
        if tries > 300 and tries % 5 ~= 0 then return false end
        if pending == 0 then return true end
        ExecuteInGameThread(function()
            for _, w in ipairs(WATCH) do
                if not w.done then
                    local fn = StaticFindObject(w.fn)
                    if fn and fn:IsValid() then
                        w.done = true; pending = pending - 1
                        local okh, err = pcall(function()
                            RegisterHook(w.fn, function(self, p1)
                                if w.skip and w.skip(p1, self) then return end
                                if w.fromParam then report(w.kind, p1, w.subject, w.level) else report(w.kind, self, w.subject, w.level, p1, w.npc) end
                            end)
                        end)
                        log(okh and ("watching " .. w.kind .. "s") or (w.kind .. " hook failed: " .. tostring(err)))
                    end
                end
            end
        end)
        return pending == 0
    end)

    log("running; writing to " .. dir)
end
