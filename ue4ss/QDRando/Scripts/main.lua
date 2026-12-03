-- QDRando: applies a randomizer seed in game.
--
--   seed.json    written by randomizer/generate.mjs (standalone) or the Archipelago client: what each location holds
--   inbox.jsonl  written by the Archipelago client: items received from other players, numbered
--
-- Placed pickups get their contents swapped when they load (ItemsToGrant + ground model). Received items are
-- handed out through FS_Cheats:GiveItem, once each: the last handed-out index is stored per save slot.
-- Location reporting stays in QDRouteLink (pickups.jsonl), which this mod does not touch.
local json = require("json")
local ASSETS = require("assets")
local VISUALS = require("visuals")

-- same folder as QDRouteLink: Desktop\QDRoute\data when it exists (marked by a .keep file), else %LOCALAPPDATA%\QDRoute
local function pick_data_dir()
    local up = os.getenv("USERPROFILE")
    if up then
        local d = up .. "\\Desktop\\QDRoute\\data\\"
        local f = io.open(d .. ".keep", "r")
        if f then f:close() return d end
    end
    return (os.getenv("LOCALAPPDATA") or ".") .. "\\QDRoute\\"
end
local DATA_DIR = pick_data_dir()
local SEED_FILE, INBOX_FILE = DATA_DIR .. "seed.json", DATA_DIR .. "inbox.jsonl"
local function log(msg) print("[QDRando] " .. msg .. "\n") end

local function read_file(path)
    local f = io.open(path, "rb")
    if not f then return nil end
    local s = f:read("a")
    f:close()
    return s
end

-- ------------------------------------------------------------------ seed
local placements = {}   -- "level/actor" -> item record (placed pickups, chests' contents, pedestals)
local EMPTY = { empty = true }   -- a pickup whose contents moved to another pickup of the same check
local by_spawn = {}     -- pickup class ("Fish_UpgradePickup_C") -> list of items, in location order (NPC, boss, event rewards)
local by_spawner = {}   -- "level/spawner" -> { item, vanilla_assets, pos } (one-time enemies whose drop is the check)
local by_evolve = {}    -- weapon item asset ("JarHammer_Item") -> { item, vanilla_assets } (weapon masteries)
local by_shop = {}      -- shop entry key ("acc_attack") -> { [unit] = item }
local shop_level = {}   -- shop entry key -> the duck level (ShopkeepUnlock1-4) that opens it, 0 = from the start
local akunra_no_boost = false   -- seed option akunra = no_boost
local pending_heal = nil        -- set by a death save: heal the respawned player to full
local heal_tick
local player_xp, weapon_xp = 1, 1   -- seed options: experience multipliers (applied by the AddXP / weapon XP hooks)
local death_save = true         -- seed option death_save: write the save to disk the moment the player dies
local start_items, seed_name = {}, nil   -- generator seeds: items handed out once at the start (AP sends them through the inbox)
-- save binding (defined below): the seed only touches the save it was started on
local rando_state          -- () -> "on" | "off" | nil (not known yet: no save loaded)
local function rando_on() return rando_state() == "on" end
local function load_seed()
    local raw = read_file(SEED_FILE)
    if not raw then log("no seed.json in " .. DATA_DIR) return end
    local ok, seed = pcall(json.decode, raw)
    if not ok or not seed then log("seed.json could not be read") return end
    local opt = (seed.options and seed.options.akunra) or (seed.slot_data and seed.slot_data.akunra)
    akunra_no_boost = (opt == "no_boost" or opt == 1)
    local ds = (seed.options and seed.options.death_save)
    if ds == nil and seed.slot_data then ds = seed.slot_data.death_save end
    death_save = not (ds == "off" or ds == 0 or ds == false)
    local function mult(k)
        local v = (seed.options and seed.options[k]) or (seed.slot_data and seed.slot_data[k])
        v = tonumber(v)
        return (v and v > 0) and v or 1
    end
    player_xp, weapon_xp = mult("player_xp"), mult("weapon_xp")
    if player_xp ~= 1 or weapon_xp ~= 1 then log(string.format("experience x%s, weapon experience x%s", player_xp, weapon_xp)) end
    seed_name = tostring(seed.seed)
    start_items = seed.slot_data and {} or (seed.start_inventory or {})
    local n, ns, nd, ne, nshop = 0, 0, 0, 0, 0
    for _, p in ipairs(seed.placements or {}) do
        local item = type(p.item) == "table" and p.item or p   -- generator format: p.item; client format: fields on p (p.item is the name)
        if p.vanilla then item = nil end   -- vanilla placements are left alone (nil keeps the location order below)
        local game = p.game or {}
        local actors = p.actors or game.actors or {}
        if game.shopKey then
            by_shop[game.shopKey] = by_shop[game.shopKey] or {}
            by_shop[game.shopKey][game.index or 1] = item or false
            shop_level[game.shopKey] = game.level or 0
            nshop = nshop + 1
        elseif game.drop then
            -- the location is the enemy's spawner; the check is whatever it drops when killed
            for _, actor in ipairs(actors) do
                by_spawner[actor] = { item = item, vanilla_assets = p.vanilla_assets or {}, pos = p.pos }
            end
            nd = nd + 1
        else
            -- a check made of several pickups (a loot sack, a pile of the same thing) hands its item out at the first
            -- pickup; the others are emptied so nothing is given twice
            local first = true
            for _, actor in ipairs(actors) do
                local cls = actor:match("^spawn/(.+)$")
                local weapon = actor:match("^evolve/(.+)$")
                if cls then
                    by_spawn[cls] = by_spawn[cls] or {}
                    table.insert(by_spawn[cls], item or false)
                    ns = ns + 1
                elseif weapon then
                    by_evolve[weapon] = { item = item, vanilla_assets = p.vanilla_assets or {} }
                    ne = ne + 1
                elseif not actor:find("^event:") and item then
                    placements[actor] = first and item or EMPTY
                    first = false
                    n = n + 1
                end
            end
        end
    end
    log(string.format("seed %s: %d placed pickups, %d spawned rewards, %d enemy drops, %d masteries, %d shop listings",
        tostring(seed.seed), n, ns, nd, ne, nshop))
end

local function item_data(asset)
    local path = ASSETS[asset]
    if not path then return nil end
    local obj = StaticFindObject(path)
    if (not obj or not obj:IsValid()) and LoadAsset then obj = LoadAsset(path) end
    if obj and obj:IsValid() then return obj end
    return nil
end

local KSL
local function soft_ref(obj)
    KSL = KSL or StaticFindObject("/Script/Engine.Default__KismetSystemLibrary")
    return KSL:Conv_ObjectToSoftObjectReference(obj)
end

-- level name and actor name of a placed pickup, the key QDRouteLink reports ("100_GR/Herb_Item_BP3_5")
local function actor_key(actor)
    local full = actor:GetFullName()            -- "<Class> /Game/.../100_GR.100_GR:PersistentLevel.Herb_Item_BP3_5"
    local level, name = full:match("/([%w_]+)%.[%w_]+:PersistentLevel%.([%w_]+)$")
    if level then return level .. "/" .. name end
    return nil
end

-- Ground model: copy the new item's pickup-class template mesh and scale (visuals.lua, generated from the pak).
-- Proven by hand (grimoire -> Iron Fruit, sword -> Wood Club); the table makes it automatic.
local function template_of(path)    -- "/Game/.../X.X_C:MeshTemplate_GEN_VARIABLE"
    local tmpl = StaticFindObject(path)
    if (not tmpl or not tmpl:IsValid()) and LoadAsset then
        local pkg, cls = path:match("^([^.]+)%.([^:]+):")
        if pkg then LoadAsset(pkg .. "." .. cls:gsub("_C$", "")) end
        tmpl = StaticFindObject(path)
    end
    if tmpl and tmpl:IsValid() then return tmpl end
    return nil
end

local MIN_VISUAL = 14   -- cm: smallest radius a swapped-in model is shown at
local function set_visual(pickup, item, comp)   -- comp: another mesh to change instead of the pickup's own
    for _, a in ipairs(item.assets or {}) do
        local cls = VISUALS[a[1]]
        if cls then
            local tmpl = template_of(cls)
            local g = comp or pickup.PickupGraphics
            if tmpl and g and g:IsValid() then
                local mesh = tmpl.StaticMesh
                if mesh and mesh:IsValid() then
                    g:SetStaticMesh(mesh)
                    g:SetRelativeScale3D(tmpl.RelativeScale3D)   -- always copy the scale (grimoire -> tiny pineapple)
                    -- some models are tiny (charms, keys): make them at least MIN_VISUAL cm in radius so they can be
                    -- seen in a chest or on the ground (the Data Charm was all but invisible, 2026-12-02)
                    pcall(function()
                        local sc = tmpl.RelativeScale3D
                        local r = mesh:GetBounds().SphereRadius * math.max(sc.X, sc.Y, sc.Z)
                        if r > 0 and r < MIN_VISUAL then
                            local k = MIN_VISUAL / r
                            g:SetRelativeScale3D({ X = sc.X * k, Y = sc.Y * k, Z = sc.Z * k })
                        end
                    end)
                    return true
                end
            end
            log("no model template for " .. a[1] .. " (" .. cls .. ")")
            return false
        end
    end
    return false
end

local function swap_contents(pickup, item, keep_model)
    if item["local"] == false then return end    -- another player's item: leave the pickup as is, the check is reported
    local assets = item.assets or {}
    if #assets == 0 and not item.empty then return end
    local map = pickup.ItemsToGrant
    local old = {}
    map:ForEach(function(k) old[#old + 1] = k:get() end)
    for _, k in ipairs(old) do map:Remove(k) end
    if item.empty then return end
    -- meal tickets last: a meal pedestal spawns the visual of its FIRST item and the mod hands out the rest
    local ordered = {}
    for _, a in ipairs(assets) do if a[1] ~= "mealticket_Item" then ordered[#ordered + 1] = a end end
    for _, a in ipairs(assets) do if a[1] == "mealticket_Item" then ordered[#ordered + 1] = a end end
    local first
    for _, a in ipairs(ordered) do
        local data = item_data(a[1])
        if data then map:Add(soft_ref(data), a[2] or 1); first = first or data else log("unknown item asset " .. tostring(a[1])) end
    end
    -- Some pickups show a fixed item instead of their contents (PickupConfigOverride: the Dagger Belt pickup names
    -- itself "Dagger Belt" whatever it holds; GetPickupConfigData reads the override before ItemsToGrant).
    -- Point the override at the new first item so the name, description and glow follow the contents.
    if first then
        local okc, errc = pcall(function()
            local ov = pickup.PickupConfigOverride
            if ov ~= nil then pickup.PickupConfigOverride = soft_ref(first) end
        end)
        if not okc then log("pickup name override not changed: " .. tostring(errc)) end
    end
    if keep_model then return end
    local okv, err = pcall(set_visual, pickup, item)
    if not okv then log("model swap failed: " .. tostring(err)) end
end

-- ------------------------------------------------------------------ received items
local given = -1
local function state_file()
    return DATA_DIR .. "ap_given.txt"
end
local function load_given()
    local s = read_file(state_file())
    given = tonumber(s or "") or -1
end
local function save_given()
    local f = io.open(state_file(), "w")
    if f then f:write(tostring(given)) f:close() end
end

-- Items go straight into the inventory through SaveFunctions:AddItemToInventory, the call FS_Cheats:GiveItem makes
-- once the item is loaded.
local function give(entry)
    local sf = StaticFindObject("/Game/Blueprints/SaveSystem/SaveFunctions.Default__SaveFunctions_C")
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if not sf or not sf:IsValid() or not pawn or not pawn:IsValid() then return false end
    for _, a in ipairs(entry.assets or {}) do
        local data = item_data(a[1])
        if data then sf:AddItemToInventory(soft_ref(data), a[2] or 1, pawn)
        else log("give: unknown item asset " .. tostring(a[1])) end
    end
    log("received " .. tostring(entry.item) .. (entry.from and entry.from ~= "" and (" from " .. entry.from) or ""))
    return true
end

-- start inventory of a generator seed: given once, remembered in start_given_<seed>.txt
local start_done = false
local function give_start()
    if not rando_on() then return end
    if start_done or #start_items == 0 or not seed_name then start_done = true return end
    local mark = DATA_DIR .. "start_given_" .. seed_name:gsub("[^%w_-]", "_") .. ".txt"
    if read_file(mark) then start_done = true return end
    if not FindFirstOf("FS_PlayerChar_C") then return end
    for _, it in ipairs(start_items) do
        if not give({ item = it.name, assets = it.assets }) then return end
    end
    local f = io.open(mark, "w")
    if f then f:write("given\n") f:close() end
    start_done = true
end

local function poll_inbox()
    if not rando_on() then return end
    local raw = read_file(INBOX_FILE)
    if not raw then return end
    for line in raw:gmatch("[^\n]+") do
        local ok, e = pcall(json.decode, line)
        if ok and e and e.index and e.index > given then
            if not e.found_here and not give(e) then return end    -- not in game yet: try again next poll
            given = e.index
            save_given()
        end
    end
end

-- ------------------------------------------------------------------ akunra no_boost
-- The game gives exactly 10 wind dashes while any ItemTags.SecretSword item (Akunra) is held
-- (PlayerMathFunctions.GetFSChargeCount). With no_boost the count is put back to the Wind Gem count, which the game
-- itself keeps in the named save data WindGemsAcquired (max of the gem relics, clamped 0-5).
-- UNTESTED in game: the hook and the named-data read are best effort and log what they do.
local function wind_gems()
    local sf = StaticFindObject("/Game/Blueprints/SaveSystem/SaveFunctions.Default__SaveFunctions_C")
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if not sf or not sf:IsValid() or not pawn or not pawn:IsValid() then return nil end
    local out = {}
    local ok = pcall(function() sf:GetNamedSaveData(FName("WindGemsAcquired"), pawn, out) end)
    if not ok then return nil end
    for _, v in pairs(out) do if type(v) == "number" then return math.floor(v) end end
    return nil
end
local hooked_dash = false
local function hook_dash_count()
    if hooked_dash or not akunra_no_boost then return end
    local ok, err = pcall(RegisterHook, "/Game/Player/Assets/Blueprints/PlayerMathFunctions.PlayerMathFunctions_C:GetFSChargeCount",
        function() end,
        function(ctx, save, world, count)
            if not akunra_no_boost or not rando_on() or not count or count:get() ~= 10 then return end
            local n = wind_gems()
            if n then count:set(n) end
        end)
    hooked_dash = ok
    log(ok and "akunra no_boost: dash count hook set" or ("akunra no_boost: hook failed: " .. tostring(err)))
end

-- ------------------------------------------------------------------ rewards that are spawned at runtime
-- None of this section has run in game yet (2026-12-01). Each piece logs what it does, so the first test run's
-- UE4SS.log shows which mechanism worked. Research notes: docs/ITEM-PLACEMENT.md, "Spawned rewards".
local KSL_R
local function soft_to_obj(ref)
    KSL_R = KSL_R or StaticFindObject("/Script/Engine.Default__KismetSystemLibrary")
    return KSL_R:Conv_SoftObjectReferenceToObject(ref)
end
local function class_name(obj) return obj:GetClass():GetFName():ToString() end
local function obj_name(obj) return obj:GetFName():ToString() end
-- actors the game spawns at runtime get generated names: "<Class>_<number>" (QDRouteLink uses the same test)
local function is_runtime_spawn(actor)
    local cls = class_name(actor)
    return obj_name(actor):match("^" .. cls:gsub("%p", "%%%0") .. "_%d+$") ~= nil, cls
end
local function held_assets(pickup)
    local names = {}
    pickup.ItemsToGrant:ForEach(function(k)
        local o = soft_to_obj(k:get())
        if o and o:IsValid() then names[obj_name(o)] = true end
    end)
    return names
end
local function hide(pickup)
    pcall(function() pickup:SetActorHiddenInGame(true); pickup:SetActorEnableCollision(false) end)
end
local function pos_of(actor)
    local v = actor:K2_GetActorLocation()
    return { v.X, v.Y, v.Z }
end
local function dist(a, b)
    local dx, dy, dz = a[1] - b[1], a[2] - b[2], a[3] - b[3]
    return math.sqrt(dx * dx + dy * dy + dz * dz)
end

-- One-time enemies: the kill hook remembers where a seeded enemy died; the drops that appear near it in the next
-- seconds and hold one of its vanilla drop items get the seed item (the first) or are emptied (the rest).
local kills = {}
local function on_kill(enemy)
    local sp = enemy.OwningSpawner
    if not sp or not sp:IsValid() then return end
    local key = actor_key(sp)
    local e = key and by_spawner[key]
    if not e or not e.item then return end
    local want = {}
    for _, a in ipairs(e.vanilla_assets or {}) do want[a[1]] = true end
    table.insert(kills, { key = key, item = e.item, want = want, pos = pos_of(enemy), t = os.time(), given = false })
    log("seeded enemy killed: " .. key)
end
local function try_drop(pickup)
    if #kills == 0 then return false end
    local now, p = os.time(), nil
    for i = #kills, 1, -1 do
        local k = kills[i]
        if now - k.t > 20 then table.remove(kills, i)
        else
            p = p or pos_of(pickup)
            if dist(p, k.pos) < 3000 then
                local held = held_assets(pickup)
                local match = false
                for n in pairs(held) do if k.want[n] then match = true end end
                if match then
                    if not k.given then
                        k.given = true
                        swap_contents(pickup, k.item)
                        log("enemy drop swapped for " .. k.key)
                    else
                        swap_contents(pickup, EMPTY); hide(pickup)
                    end
                    return true
                end
            end
        end
    end
    return false
end

-- the five meal pedestal classes (Chicken_Upgrade_Pedestal_C, Fish_UpgradePedestal_C, ...), all Food_Pedestal_Base
local function is_meal_pedestal(actor)
    return class_name(actor):match("Upgrade_?Pedestal_C$") ~= nil
end

-- Meal pedestals don't grant their own contents: Pickup spawns the "Drop BP" of their FIRST item (which grants
-- itself) and a meal ticket next to it. The pedestal keeps its vanilla food; its pickup is remembered for a few
-- seconds, the spawned food (a Food_Pickup_Base, so its eat sequence runs as usual) gets the seed item and the spawned
-- ticket is emptied (a seed item that includes a ticket carries it in its own list).
local pending_pedestal = nil
local function on_pedestal_pickup(pedestal)
    local key = actor_key(pedestal)
    local item = key and placements[key]
    if item and not item.empty and item["local"] ~= false then
        pending_pedestal = { item = item, t = os.time(), key = key }
    end
end
local is_meal   -- defined with the stand-ins below
local function on_any_pickup(pickup)   -- pre-hook: runs before the pickup grants anything; true when handled
    if not pending_pedestal or os.time() - pending_pedestal.t > 3 then pending_pedestal = nil return false end
    local spawned, cls = is_runtime_spawn(pickup)
    if not spawned then return false end
    if cls == "mealticket_BP_C" then
        swap_contents(pickup, EMPTY)
        log("meal ticket of " .. pending_pedestal.key .. " emptied")
        return true
    end
    if pending_pedestal.used == pickup:GetFullName() then return true end   -- the same food, seen again
    if not pending_pedestal.used then
        pending_pedestal.used = pickup:GetFullName()
        -- the food being eaten keeps its food model, unless the seed item is itself a meal: then it shows that meal
        swap_contents(pickup, pending_pedestal.item, not is_meal(pending_pedestal.item))
        log("meal pedestal " .. pending_pedestal.key .. " swapped (" .. cls .. ")")
        return true
    end
    return false
end

-- NPC, ghost, boss and event rewards: one location per pickup class (spawn/<Class>), except Chef Gagi's six
-- pizzas, which are told apart by the reward index SetUpReward is called with.
local function reward_for_class(cls) local l = by_spawn[cls]; return l, l and #l or 0 end
local last_setup = nil   -- { npc, index, t }: the last NPC_MultiReward_Base SetUpReward call (pre-hook)
-- which of several locations sharing a reward class this NPC's reward index is (Chef Gagi's six pizzas)
local function reward_ordinal(npc, index, cls)
    local ord = 0
    local rl = npc.RewardList
    for i = 1, (index or 0) + 1 do
        local entry = rl[i]
        local c = entry and entry["ItemPickup_2_3C01E2484933689ED08E15911CC55E43"]
        if c and c:IsValid() and c:GetFName():ToString() == cls then ord = ord + 1 end
    end
    return math.max(ord, 1)
end
local function on_set_up_reward(npc, index)
    local reward = npc["Reward Actor"]
    if not reward or not reward:IsValid() then return end
    local cls = class_name(reward)
    local list, n = reward_for_class(cls)
    if n == 0 then return end
    local ord = n > 1 and reward_ordinal(npc, index, cls) or 1
    local item = list[ord]
    if item then
        swap_contents(reward, item)
        log(string.format("reward %s #%d swapped (index %s)", cls, ord, tostring(index)))
    end
end

-- Meal pedestals holding something other than a meal: the pedestal (table, cloche, food) is hidden and a plain
-- pickup lies in its place holding the seed item and showing its model, so taking it plays the normal hold-up
-- animation instead of eating. Taking it marks the pedestal taken in the save (its own "Save Data Index to World
-- Save"(0, 1), as its Interact does) and logs the pedestal to pickups.jsonl the way QDRouteLink would.
--
-- Second version (the first crashed the game, 2026-12-02 12:11): a stand-in is made only when the player is within
-- 50 m, one per second; it is always the same plain pickup class (Spirit Oil's, contents and model swapped) rather
-- than the seed item's own class; and nothing keeps actor references across ticks: pedestals and stand-ins are
-- looked up by object path every time.
local MEAL_ASSETS = { Chicken_Upgrade = true, Clam_Upgrade = true, Fish_Upgrade_Data = true, Lobster_Upgrade = true,
    Meat_Upgrade = true, Pizza_Upgrade = true }
is_meal = function(item)
    for _, a in ipairs(item.assets or {}) do if MEAL_ASSETS[a[1]] then return true end end
    return false
end
local STAND_INS = true
local STAND_IN_CLASS = "/Game/Items/Consumables/WeaponXPOrb/WeaponXPPotion_Pickup_Bp.WeaponXPPotion_Pickup_Bp_C"
local STAND_IN_RANGE = 5000            -- cm
local STAND_IN_LIFT = 40               -- cm above the pedestal's origin
local STAND_IN_REACH = 120             -- cm, radius of the stand-in's interaction sphere
local pending_stand_ins = {}           -- pedestal object path -> { key, item }
local stand_ins = {}                   -- pedestal object path -> { sp = stand-in object path, key }
local stand_in_paths = {}              -- stand-in object path -> true
local GS
local function obj_path(o) return (o:GetFullName():match("^%S+ (.+)$")) end
local function find(path) local o = path and StaticFindObject(path); if o and o:IsValid() then return o end; return nil end
local function stand_in_class()
    local cls = find(STAND_IN_CLASS)
    if not cls and LoadAsset then LoadAsset("/Game/Items/Consumables/WeaponXPOrb/WeaponXPPotion_Pickup_Bp.WeaponXPPotion_Pickup_Bp"); cls = find(STAND_IN_CLASS) end
    return cls
end
local making_stand_in = false   -- set while the mod spawns its own stand-in (the creation hook leaves it alone)
local function make_stand_in(pedestal, path, key, item)
    local cls = stand_in_class()
    if not cls then log("stand-in: pickup class not loaded yet") return false end
    GS = GS or StaticFindObject("/Script/Engine.Default__GameplayStatics")
    -- under the food, near the floor (the pedestal's origin) rather than at table height, where it floated
    local at = pedestal.PickupGraphics:K2_GetComponentLocation()
    local base = pedestal:K2_GetActorLocation()
    local z = math.min(at.Z, base.Z + STAND_IN_LIFT)
    local xf = { Rotation = { X = 0, Y = 0, Z = 0, W = 1 }, Translation = { X = at.X, Y = at.Y, Z = z }, Scale3D = { X = 1, Y = 1, Z = 1 } }
    making_stand_in = true
    local okS, actor = pcall(function() return GS:BeginDeferredActorSpawnFromClass(pedestal, cls, xf, 1, nil) end)
    making_stand_in = false
    if not okS then actor = nil end
    if not actor or not actor:IsValid() then log("stand-in: spawn failed at " .. key) return false end
    local sp = obj_path(actor)
    stand_in_paths[sp] = true          -- before FinishSpawning: the spawn handler must leave it alone
    actor.TransientPickup = true
    GS:FinishSpawningActor(actor, xf)
    swap_contents(actor, item)
    -- a generous interaction sphere: the player's interact trace has to hit it, and the stock one is small
    local okR = pcall(function() actor.InteractCollision:SetSphereRadius(STAND_IN_REACH, true) end)
    if not okR then log("stand-in: interaction sphere not enlarged at " .. key) end
    pedestal:SetActorHiddenInGame(true)
    pedestal:SetActorEnableCollision(false)
    stand_ins[path] = { sp = sp, key = key, item = item }
    log("stand-in for " .. key .. ": " .. tostring(item.name or item.item))
    return true
end
local function report_pedestal(pedestal, key)
    local level, name = key:match("^(.-)/(.+)$")
    local at = pedestal:K2_GetActorLocation()
    local line = string.format('{"utc":"%s","kind":"pickup","level":"%s","actor":"%s","class":"%s","x":%.0f,"y":%.0f,"z":%.0f,"standin":true}\n',
        os.date("!%Y-%m-%dT%H:%M:%SZ"), level, name, class_name(pedestal), at.X, at.Y, at.Z)
    local f = io.open(DATA_DIR .. "pickups.jsonl", "a")
    if f then f:write(line) f:close() end
end
-- where the stand-in would appear (the food's spot), or nil for a pedestal with no real position yet: pedestals in
-- levels that are loaded but not placed report the world origin, which once put them all "near" the player
local function placed_at(ped)
    local function real(v) return v and (math.abs(v.X) + math.abs(v.Y) + math.abs(v.Z)) > 1 end
    local a = ped:K2_GetActorLocation()
    local v = ped.PickupGraphics and ped.PickupGraphics:K2_GetComponentLocation()
    if not real(a) or not real(v) then return nil end
    return { v.X, v.Y, v.Z }
end
local function on_stand_in_pickup(pickup)   -- pre-hook on every ItemPickup_Base Pickup
    if not next(stand_in_paths) or not pickup or not pickup:IsValid() then return end
    local sp = obj_path(pickup)
    if not stand_in_paths[sp] then return end
    for _, s in pairs(stand_ins) do if s.sp == sp then s.taken = true end end
end
local function stand_in_tick()
    if not rando_on() then return end
    -- stand-ins taken or left behind by an unloaded level
    for path, s in pairs(stand_ins) do
        local ped, act = find(path), find(s.sp)
        if not ped then
            if act then pcall(function() act:K2_DestroyActor() end) end
            stand_ins[path] = nil; stand_in_paths[s.sp] = nil
        elseif s.taken or (act and act.bHidden == true) then
            local okS, errS = pcall(function() ped["Save Data Index to World Save"](ped, 0, 1) end)
            if not okS then log("stand-in: pedestal not saved as taken: " .. tostring(errS)) end
            pcall(function() ped.Acquired = true end)
            pcall(report_pedestal, ped, s.key)
            log("stand-in taken: " .. s.key)
            stand_ins[path] = nil; stand_in_paths[s.sp] = nil
        elseif not act then
            -- gone without being picked up (a level or save reload): make it again later
            stand_ins[path] = nil; stand_in_paths[s.sp] = nil
            pending_stand_ins[path] = { key = s.key, item = s.item }
        end
    end
    -- at most one new stand-in per tick, only near the player
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if not pawn or not pawn:IsValid() then return end
    local p = pos_of(pawn)
    for path, w in pairs(pending_stand_ins) do
        local ped = find(path)
        if not ped then pending_stand_ins[path] = nil             -- unloaded: NotifyOnNewObject queues it again
        elseif ped.Acquired == true or stand_ins[path] then pending_stand_ins[path] = nil
        elseif placed_at(ped) and dist(p, placed_at(ped)) < STAND_IN_RANGE then
            pending_stand_ins[path] = nil
            local ok, err = pcall(make_stand_in, ped, path, w.key, w.item)
            if not ok then log("stand-in failed at " .. w.key .. ": " .. tostring(err)) end
            return
        end
    end
end

-- NPCs that show the item they will hand over before they do (Captain Aganmi wears his necklace): the model they
-- show becomes the seed item's, as a hint. NPC class -> { mesh component, reward pickup class (spawn/<class>) }
local NPC_PREVIEWS = { Raider_NPC_BP_C = { "Necklace", "RaidersFineNecklace_Pickup_C" } }
local npc_previewed = {}
local function npc_preview_tick()
    for cls, w in pairs(NPC_PREVIEWS) do
        local npc = FindFirstOf(cls)
        if npc and npc:IsValid() then
            local path = obj_path(npc)
            local list = by_spawn[w[2]]
            local item = list and list[1]
            if not npc_previewed[path] and item and item["local"] ~= false and not item.empty then
                npc_previewed[path] = true
                local comp = npc[w[1]]
                if comp and comp:IsValid() then
                    local ok, err = pcall(set_visual, npc, item, comp)
                    log(ok and (cls .. " shows " .. tostring(item.name or item.item)) or ("npc preview failed: " .. tostring(err)))
                end
            end
        end
    end
end

-- runtime pickup class -> the placed pickup whose location it hands out (logic.json "runtime" actors)
local HANDOVER = { Knight_RustySwordPickup_C = "100_GR/Knight_RustySwordPickup_2" }
-- story bosses hand their reward over through a dummy NPC that spawns the pickup (not an enemy drop): reward pickup
-- class -> the boss location. The Necronomicon drops two (Gold Duck + Acid Vial): the location's item goes in the
-- first, the second is emptied (2026-12-02: the Shrine Guardian still gave its Stone Duck).
local BOSS_REWARDS = {
    StoneDuckShopUnlock_BP_C = { "100_GR/ShrinebossSpawner" },
    SilverDuckShopUnlockKey_BP_C = { "210_AQ_underground/WhaleKingSpawner" },
    GoldDuckShopUnlockKey_BP_C = { "300_LIB/Necronomicon_Boss_Spawner" },
    AcidVial_Pickup_C = { "300_LIB/Necronomicon_Boss_Spawner", empty = true },
    MechDuckShopUnlock_BP_C = { "500_AUT/LargeRobot_Rusted_Spawner_2" },
}
-- pickup class a mastery drops -> the weapon whose mastery it is (evolve/<weapon> in the seed)
local EVOLVE_DROPS = { TridentKey_02_BP_C = "TridentKeyTrident_Item", JarHammerTreasure_Pickup_C = "JarHammer_Item" }
-- Diagnostics (2026-12-02: some NPC rewards gave the vanilla item as well as the seed item): what a runtime reward
-- pickup holds at the moment it is picked up
local function log_grants(pickup)
    if not pickup or not pickup:IsValid() then return end
    local cls = pickup:GetClass():GetFName():ToString()
    if not (HANDOVER[cls] or BOSS_REWARDS[cls] or EVOLVE_DROPS[cls] or by_spawn[cls]) then return end
    local names = {}
    pcall(function() pickup.ItemsToGrant:ForEach(function(k, v) local n = "?"; pcall(function() n = k:get():ToString():match("([%w_]+)$") end); names[#names + 1] = n .. " x" .. tostring(v:get()) end) end)
    log("picked up " .. cls .. ": " .. (#names > 0 and table.concat(names, ", ") or "(nothing)"))
end


local spawn_queue = {}     -- pickups that loaded before the save's binding was known: object paths
-- pickups the spawn handler has seen (by object path): it runs 50 ms after a pickup appears, and when an NPC hands
-- the pickup straight over (Aganmi's necklace, 2026-12-02) the Pickup pre-hook runs it first, before the grant
local spawn_seen, spawn_seen_n = {}, 0
local pending_visual = {}   -- pickups swapped at creation: path -> item, their model is set by the delayed handler

-- The item a runtime reward pickup of this class holds, or nil when it is not one: hand-overs, story boss rewards,
-- mastery drops and NPC / event rewards (spawn/<Class>; several locations of one class need the last SetUpReward).
local function runtime_item(cls)
    local h = HANDOVER[cls] and placements[HANDOVER[cls]]
    if h then return h, "hand-over" end
    local boss = BOSS_REWARDS[cls]
    if boss and placements[boss[1]] then return boss.empty and EMPTY or placements[boss[1]], "boss reward" end
    local weapon = EVOLVE_DROPS[cls]
    local m = weapon and by_evolve[weapon]
    if m and m.item and not m.done then m.done = true; return m.item, "mastery drop" end
    local list, n = reward_for_class(cls)
    if n == 1 then return list[1], "reward" end
    if n > 1 and last_setup and os.clock() - last_setup.t < 2 and last_setup.npc:IsValid() then
        return list[reward_ordinal(last_setup.npc, last_setup.index, cls)], "reward"
    end
    return nil
end

-- Called as the object is created (NotifyOnNewObject), before the game can hand it over: NPCs spawn a reward and
-- pick it up for you within a frame or two, faster than the delayed handler (Aganmi, Erma, 2026-12-02). Only the
-- contents change here (its mesh does not exist yet); the delayed handler sets the model.
local function swap_at_creation(obj)
    if making_stand_in or pending_pedestal then return end   -- our own stand-ins; a meal pedestal's food
    local cls = obj:GetClass():GetFName():ToString()
    if not (HANDOVER[cls] or BOSS_REWARDS[cls] or EVOLVE_DROPS[cls] or by_spawn[cls]) then return end
    if rando_state() ~= "on" then return end
    local item, what = runtime_item(cls)
    if not item then return end
    local path = obj_path(obj)
    swap_contents(obj, item, true)
    pending_visual[path] = item
    spawn_seen[path] = true; spawn_seen_n = spawn_seen_n + 1
    log(what .. " " .. cls .. " -> " .. tostring(item.name or item.item or (item.empty and "(emptied)")) .. " (at creation)")
end

local function on_pickup_spawned(pickup)
    if not pickup or not pickup:IsValid() then return end
    local seen_path = obj_path(pickup)
    local pv = pending_visual[seen_path]
    if pv then
        pending_visual[seen_path] = nil
        if not pv.empty then pcall(set_visual, pickup, pv) end
        return
    end
    if spawn_seen[seen_path] then return end
    local st = rando_state()
    if st == nil then spawn_queue[#spawn_queue + 1] = seen_path return end   -- handled once the save is known
    spawn_seen[seen_path] = true; spawn_seen_n = spawn_seen_n + 1
    if spawn_seen_n > 4000 then spawn_seen, spawn_seen_n = { [seen_path] = true }, 1 end
    if st ~= "on" then return end
    local key = actor_key(pickup)
    local item = key and placements[key]
    if item then
        local ok, err
        if STAND_INS and is_meal_pedestal(pickup) and not item.empty and item["local"] ~= false and not is_meal(item) then
            pending_stand_ins[obj_path(pickup)] = { key = key, item = item }   -- made when the player comes near
            return
        end
        if is_meal_pedestal(pickup) then
            -- keep the pedestal's own food: its pickup sequence spawns and eats that food's pickup and waits for it
            -- (a seed item's pickup class there froze the player, 2026-12-02). The spawned food gets the seed item
            -- (on_any_pickup); here only the model under the cloche changes.
            -- a meal on a meal pedestal: show the seed meal's own model under the cloche (fish where the chicken was)
            ok, err = pcall(set_visual, pickup, item)
        else
            ok, err = pcall(swap_contents, pickup, item)
        end
        if not ok then log("swap failed at " .. key .. ": " .. tostring(err)) end
        return
    end
    local spawned, cls = is_runtime_spawn(pickup)
    if not spawned then return end
    if stand_in_paths[obj_path(pickup)] then return end   -- our own stand-in
    -- a meal pedestal's food or ticket (backup for the Pickup pre-hook: the eat sequence grants well after spawning)
    if pending_pedestal and on_any_pickup(pickup) then return end
    -- hand-overs: the game spawns a copy of a placed pickup at runtime (Knight Ekonta hands you his sword)
    local placed = HANDOVER[cls] and placements[HANDOVER[cls]]
    if placed then
        local ok, err = pcall(swap_contents, pickup, placed)
        log(ok and ("hand-over " .. cls .. " swapped") or ("hand-over swap failed: " .. tostring(err)))
        return
    end
    local boss = BOSS_REWARDS[cls]
    local bitem = boss and placements[boss[1]]
    if bitem then
        local ok, err = pcall(swap_contents, pickup, boss.empty and EMPTY or bitem)
        log(ok and ("boss reward " .. cls .. (boss.empty and " emptied" or (" -> " .. tostring(bitem.name or bitem.item)))) or ("boss reward swap failed: " .. tostring(err)))
        return
    end
    -- masteries that break the weapon and drop their result as a pickup (the Trident drops the Ruby Trident Head, the
    -- Jar Club the Jigeki symbol;
    -- "DoEvo Weapon Swap" never runs for them, 2026-12-02)
    local weapon = EVOLVE_DROPS[cls]
    local m = weapon and by_evolve[weapon]
    if m and m.item and not m.done then
        m.done = true
        local ok, err = pcall(swap_contents, pickup, m.item)
        log(ok and ("mastery drop " .. cls .. " -> " .. tostring(m.item.name or m.item.item)) or ("mastery drop swap failed: " .. tostring(err)))
        return
    end
    if try_drop(pickup) then return end
    local list, n = reward_for_class(cls)
    if n ~= 1 or not list[1] then return end      -- several locations share the class: SetUpReward picks
    -- a transient pickup with no owner is a meal pedestal's food or an item this mod hands out: not a reward
    local owner = pickup:GetOwner()
    if pickup.TransientPickup == true and not (owner and owner:IsValid()) then return end
    local ok, err = pcall(swap_contents, pickup, list[1])
    log(ok and ("reward " .. cls .. " swapped") or ("reward swap failed for " .. cls .. ": " .. tostring(err)))
end

-- ------------------------------------------------------------------ weapon masteries
-- PlayerStatsAndUtils "DoEvo Weapon Swap"(Item) consumes the weapon and adds its Evolution (the Jar Club becomes the
-- Jar Hammer Treasure, the Trident the Ruby Trident Key). After it runs, take the vanilla result back and give the
-- seed item instead.
local function save_fns() return StaticFindObject("/Game/Blueprints/SaveSystem/SaveFunctions.Default__SaveFunctions_C") end
local function on_evolve(weapon)
    local m = by_evolve[obj_name(weapon)]
    if not m or not m.item or m.item["local"] == false or m.done then return end
    m.done = true
    local sf, pawn = save_fns(), FindFirstOf("FS_PlayerChar_C")
    if not sf or not sf:IsValid() then log("mastery: SaveFunctions not found") return end
    for _, a in ipairs(m.vanilla_assets or {}) do
        local data = item_data(a[1])
        if data then pcall(function() sf:TryConsumingItemFromInventory(soft_ref(data), a[2] or 1, pawn, {}) end) end
    end
    give({ item = m.item.name or m.item.item, assets = m.item.assets })
    log("mastery " .. obj_name(weapon) .. " -> " .. tostring(m.item.name or m.item.item))
end

-- ------------------------------------------------------------------ shop
-- The stock table is the data asset /Game/Blueprints/Shop/Shop (ShopConfigData.Stock: entry key -> entry). The shop
-- shows and sells each entry's ItemsToGrant, and the save counts purchases per key (ShopPurchases). Each entry is
-- set to the item of its next unsold unit: unit = purchases + 1. Re-checked every 2 s, so two units of one entry
-- bought within 2 s give the second the first's item.
local shop_vanilla = {}   -- key -> { {asset, count}, ... } as the game shipped it
local shop_unit = {}      -- key -> unit currently written
local function active_save()
    local g = StaticFindObject("/Game/Blueprints/ActiveSaveGetter.Default__ActiveSaveGetter_C")
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if g and g:IsValid() and pawn and pawn:IsValid() then
        local out = {}
        local ok = pcall(function() g:GetCurrentlyActiveSave(pawn, out) end)
        if ok then for _, v in pairs(out) do if type(v) == "userdata" and v:IsValid() then return v end end end
    end
    local s = FindFirstOf("FS_SaveGame")
    if s and s:IsValid() then return s end
    return nil
end
-- Purchases are locations too: each new unit bought is logged to pickups.jsonl as level "shop", actor "<key>#<unit>",
-- the key the trackers and the Archipelago client match (game.actors of the shop locations).
local shop_reported = {}
local function report_purchases(bought)
    for key, n in pairs(bought) do
        if by_shop[key] then
            local from = (shop_reported[key] or 0) + 1
            for unit = from, n do
                local f = io.open(DATA_DIR .. "pickups.jsonl", "a")
                if f then
                    f:write(string.format('{"utc":"%s","kind":"shop","level":"shop","actor":"%s#%d","class":"ShopPurchase"}\n',
                        os.date("!%Y-%m-%dT%H:%M:%SZ"), key, unit))
                    f:close()
                end
                log(string.format("shop purchase %s #%d", key, unit))
            end
            if n > (shop_reported[key] or 0) then shop_reported[key] = n end
        end
    end
end
local function shop_restore(shop)
    shop.Stock:ForEach(function(k, v)
        local key = k:get():ToString()
        if shop_unit[key] and shop_vanilla[key] then
            local map = v:get().ItemsToGrant
            local old = {}
            map:ForEach(function(sk) old[#old + 1] = sk:get() end)
            for _, sk in ipairs(old) do map:Remove(sk) end
            for _, a in ipairs(shop_vanilla[key]) do local d = item_data(a[1]); if d then map:Add(soft_ref(d), a[2] or 1) end end
        end
    end)
    shop_unit = {}
end
local function shop_tick()
    if next(by_shop) == nil then return end
    local st = rando_state()
    if st ~= "on" then
        if st == "off" and next(shop_unit) then
            local shop = StaticFindObject("/Game/Blueprints/Shop/Shop.Shop")
            if shop and shop:IsValid() then shop_restore(shop); log("shop back to vanilla (save not bound to this seed)") end
        end
        return
    end
    local shop = StaticFindObject("/Game/Blueprints/Shop/Shop.Shop")
    if not shop or not shop:IsValid() then return end
    local bought = {}
    local save = active_save()
    if save then pcall(function() save.ShopPurchases:ForEach(function(k, v) bought[k:get():ToString()] = v:get() end) end) end
    report_purchases(bought)
    shop.Stock:ForEach(function(k, v)
        local key = k:get():ToString()
        local units = by_shop[key]
        if not units then return end
        local entry = v:get()
        local map = entry.ItemsToGrant
        if not shop_vanilla[key] then
            local orig = {}
            map:ForEach(function(sk, sc)
                local o = soft_to_obj(sk:get())
                if o and o:IsValid() then orig[#orig + 1] = { obj_name(o), sc:get() } end
            end)
            shop_vanilla[key] = orig
        end
        local unit = (bought[key] or 0) + 1
        if shop_unit[key] == unit then return end
        local item = units[unit]
        if item == nil and unit > 1 then item = units[#units] end   -- sold out: leave the last unit's item showing
        if not item or item["local"] == false then item = { assets = shop_vanilla[key] } end
        local ok, err = pcall(function()
            local old = {}
            map:ForEach(function(sk) old[#old + 1] = sk:get() end)
            for _, sk in ipairs(old) do map:Remove(sk) end
            for _, a in ipairs(item.assets or {}) do
                local data = item_data(a[1])
                if data then map:Add(soft_ref(data), a[2] or 1) end
            end
            local first = item.assets and item.assets[1] and item_data(item.assets[1][1])
            if first then pcall(function() entry.DisplayItem = soft_ref(first) end) end
        end)
        shop_unit[key] = unit
        log(ok and string.format("shop %s unit %d -> %s", key, unit, tostring(item.name or item.item or "vanilla"))
            or ("shop " .. key .. " failed: " .. tostring(err)))
    end)
end

-- ------------------------------------------------------------------ shop: key-item marker and Umbada's hints
local function is_key(item) return item and item ~= false and type(item.classification) == "string" and item.classification:find("^progression") ~= nil and item["local"] ~= false end
local function item_name(item) return item.name or item.item or "?" end
-- does an unsold unit of this listing (the next one or any later one) hold a key item?
local function chain_has_key(key)
    local units = by_shop[key]
    if not units then return false end
    local next_unit = (shop_reported[key] or 0) + 1
    for u, it in pairs(units) do if u >= next_unit and is_key(it) then return true end end
    return false
end
-- key items in unsold units of listings opened by duck level `level` (nil: every level)
local function key_items_for(level)
    local names, seen = {}, {}
    for key, units in pairs(by_shop) do
        if level == nil or (shop_level[key] or 0) == level then
            local next_unit = (shop_reported[key] or 0) + 1
            for u, it in pairs(units) do
                if u >= next_unit and is_key(it) and not seen[item_name(it)] then seen[item_name(it)] = true; names[#names + 1] = item_name(it) end
            end
        end
    end
    table.sort(names)
    return names
end

-- A listing whose remaining units hold a key item gets " *" after its price (ShopEntry.Price, set in its Refresh).
local function mark_entry(entry)
    local key = entry.ShopEntryname:ToString()
    if not chain_has_key(key) then return end
    local price = entry.ShopEntryConfig.Price
    entry.Price:SetText(FText(tostring(price) .. " *"))
end

-- Umbada's dialogue (FS_DialogueData: Greetings[].DialogueSequence.DialogueSequence[].Entry). Her everyday greeting
-- ("Greet") gets "Wow, <key item> seems very popular today!"; each duck turn-in's last line gets the key items that
-- duck's shop level brings. The original lines are kept and the hint re-appended as purchases change.
local DUCK_DIALOGUES = {
    { path = "/Game/NPCs/Merchant/Merchant_TurnInSilverDuck.Merchant_TurnInSilverDuck", level = 1 },
    { path = "/Game/NPCs/Merchant/Merchant_TurnInGoldDuck.Merchant_TurnInGoldDuck", level = 2 },
    { path = "/Game/NPCs/Merchant/Merchant_TurnInMechDuck.Merchant_TurnInMechDuck", level = 3 },
    { path = "/Game/NPCs/Merchant/Merchant_TurnInSecretDuck.Merchant_TurnInSecretDuck", level = 4 },
}
local dialogue_orig = {}   -- path#greeting#line -> original text
local function set_line(obj, path, g, l, suffix)
    local seq = obj.Greetings[g].DialogueSequence.DialogueSequence
    local id = path .. "#" .. g .. "#" .. l
    if not dialogue_orig[id] then dialogue_orig[id] = seq[l].Entry:ToString() end
    local text = dialogue_orig[id] .. (suffix or "")
    seq[l].Entry = FText(text)
end
local popular_pick = nil
local function patch_dialogues()
    if next(by_shop) == nil or not rando_on() then return end
    local main = StaticFindObject("/Game/NPCs/Merchant/Merchant_Dialogue.Merchant_Dialogue")
    if main and main:IsValid() then
        local keys = key_items_for(nil)
        local seen_pick = false
        for _, n in ipairs(keys) do if n == popular_pick then seen_pick = true end end
        if not seen_pick then popular_pick = keys[math.random(math.max(#keys, 1))] end
        -- greeting 3 (1-based) is "Greet": the everyday line once she knows you
        set_line(main, "main", 3, 1, popular_pick and ("\nWow, " .. popular_pick .. " seems very popular today!") or "")
    end
    for _, d in ipairs(DUCK_DIALOGUES) do
        local obj = StaticFindObject(d.path)
        if obj and obj:IsValid() then
            local keys = key_items_for(d.level)
            set_line(obj, d.path, 1, 3, #keys > 0 and ("\nWord is these will be in demand: " .. table.concat(keys, ", ") .. ".") or "")
        end
    end
end

-- ------------------------------------------------------------------ hooks
local function xp_bonus(kind, weapon, extra)
    if not extra or extra <= 0 then return end
    ExecuteWithDelay(100, function() ExecuteInGameThread(function()
        local ok, err = pcall(function()
            local s = active_save()
            if not s then return end
            if kind == "player" then s.XPAmount = s.XPAmount + extra return end
            local done = false
            s.WeaponXP:ForEach(function(k, v)
                if not done and k:get():GetFullName() == weapon then v:set(v:get() + extra); done = true end
            end)
        end)
        if not ok then log("xp bonus: " .. tostring(err)) end
    end) end)
end

local HOOKS = {
    -- Save on death: FS_PlayerChar:Kill clears the suspend saves and the game then reloads the save on disk, losing
    -- everything picked up since the last rest (and, with Archipelago, items the server already counts as received).
    -- Writing the active save to disk first (SaveFunctions:SaveGameToDisk, what resting does) keeps them; the
    -- respawn point is still the last Crystal Monument (the player's LastCheckpoint).
    { fn = "/Game/Player/FS_PlayerChar.FS_PlayerChar_C:Kill",
      pre = function(self)
          if not death_save then return end
          local sf = StaticFindObject("/Game/Blueprints/SaveSystem/SaveFunctions.Default__SaveFunctions_C")
          local pawn = self:get()
          if sf and sf:IsValid() and pawn and pawn:IsValid() then
              sf:SaveGameToDisk(pawn)
              pending_heal = { dead = pawn:GetFullName(), seen = 0 }
              log("died: game saved first (death_save)")
          end
      end },
    -- experience multipliers (seed options player_xp / weapon_xp): scale the amount before the game adds it
    -- Experience multipliers (seed options player_xp / weapon_xp). The amount is only read, never changed (rewriting
    -- it inside the call hung the game, 2026-12-02); 0.1 s later the extra is added straight to the save's totals:
    -- XPAmount for the player, the weapon's WeaponXP entry (Spirit Oil included). A level or weapon level the bonus
    -- alone reaches shows at the next gain. Tested live at x2, 2026-12-02.
    { fn = "/Game/Player/FS_PlayerChar.FS_PlayerChar_C:AddXP",
      pre = function(self, xp) if player_xp ~= 1 and xp then xp_bonus("player", nil, math.floor(xp:get() * (player_xp - 1) + 0.5)) end end },
    { fn = "/Game/Player/FS_PlayerChar.FS_PlayerChar_C:GrantXPDirectlyToWeapon",
      pre = function(self, xp, w)
          if weapon_xp == 1 or not xp or not w then return end
          local wobj = w:get()
          if wobj and wobj:IsValid() then xp_bonus("weapon", wobj:GetFullName(), xp:get() * (weapon_xp - 1)) end
      end },
    { fn = "/Game/Enemies/EnemyBase.EnemyBase_C:Kill",
      pre = function(self, noRewards) if not (noRewards and noRewards:get() == true) then on_kill(self:get()) end end },
    { fn = "/Game/Items/Upgrades/SharedContent/Food_Pedestal_Base.Food_Pedestal_Base_C:Pickup",
      pre = function(self) on_pedestal_pickup(self:get()) end },
    { fn = "/Game/Blueprints/ItemPickup_Base.ItemPickup_Base_C:Pickup", pre = function(self)
          local o = self:get()
          if o and o:IsValid() and not spawn_seen[obj_path(o)] then pcall(on_pickup_spawned, o) end   -- picked up within 50 ms
          log_grants(o); on_stand_in_pickup(o); on_any_pickup(o)
      end },
    { fn = "/Game/Items/Upgrades/SharedContent/Food_Pickup_Base.Food_Pickup_Base_C:Pickup", pre = function(self)
          local o = self:get()
          if o and o:IsValid() and not spawn_seen[obj_path(o)] and not pending_pedestal then pcall(on_pickup_spawned, o) end
          log_grants(o); on_any_pickup(o)
      end },
    { fn = "/Game/Items/Treasure/Shared/TreasurePickup_Base.TreasurePickup_Base_C:Pickup", pre = function(self)
          local o = self:get()
          if o and o:IsValid() and not spawn_seen[obj_path(o)] then pcall(on_pickup_spawned, o) end
          log_grants(o)
      end },
    { fn = "/Game/Items/KeyItems/Mealticket/mealticket_BP.mealticket_BP_C:Pickup", pre = function(self) on_any_pickup(self:get()) end },
    -- (no "post" hooks: they never run in this game, 2026-12-02; a pre-hook plus a short delay instead)
    { fn = "/Game/NPCs/NPC_MultiReward_Base.NPC_MultiReward_Base_C:SetUpReward",
      pre = function(self, index)
          local npc, idx = self:get(), index and index:get()
          last_setup = { npc = npc, index = idx, t = os.clock() }
          ExecuteWithDelay(30, function() ExecuteInGameThread(function()
              if npc:IsValid() then local ok, err = pcall(on_set_up_reward, npc, idx); if not ok then log("reward setup: " .. tostring(err)) end end
          end) end)
      end },
    { fn = "/Game/Blueprints/Shop/ShopEntry.ShopEntry_C:Refresh", pre = function(self)
          local e = self:get()
          ExecuteWithDelay(30, function() ExecuteInGameThread(function() if e:IsValid() then pcall(mark_entry, e) end end) end)
      end },
    -- After a purchase the shop menu keeps showing the copies of the listings it made when it opened: the next unit's
    -- seed item and newly unlocked listings (a weapon's capacity listing) only appeared after reopening. Rewrite the
    -- stock right away and rebuild the menu's list ("Refresh List" rebuilds the entries from the stock table).
    { fn = "/Game/Blueprints/Shop/ShopMenu.ShopMenu_C:Refresh Post Transaction",
      pre = function(self)
          local menu = self:get()
          ExecuteWithDelay(150, function() ExecuteInGameThread(function()
              local ok, err = pcall(shop_tick)
              if not ok then log("shop refresh: " .. tostring(err)) end
              if menu and menu:IsValid() then
                  local okR, errR = pcall(function() menu["Refresh List"](menu) end)
                  log(okR and "shop list refreshed" or ("shop list refresh failed: " .. tostring(errR)))
              end
          end) end)
      end },
    { fn = "/Game/Player/PlayerStatsAndUtils.PlayerStatsAndUtils_C:DoEvo Weapon Swap",
      pre = function(self, item)
          local w = item and item:get()
          if not (w and w:IsValid()) then return end
          ExecuteWithDelay(300, function() ExecuteInGameThread(function() local ok, err = pcall(on_evolve, w); if not ok then log("mastery: " .. tostring(err)) end end) end)
      end },
}
local hooks_left = #HOOKS

-- After a death save the respawn restores the HP the save held at the moment of death (a sliver). Once the respawned
-- player has been up for three ticks (the game has finished restoring from the save), heal to full as resting would.
heal_tick = function()
    if not pending_heal then return end   -- calls queued while a level loaded can run after the heal is done
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if pawn and pawn:IsValid() and pawn.IsDead == true then pending_heal.was_dead = true end
    if not pawn or not pawn:IsValid() or pawn.IsDead == true then pending_heal.seen = 0; pending_heal.since = nil return end
    if pawn:GetFullName() == pending_heal.dead and pending_heal.seen == 0 and not pending_heal.was_dead then return end
    pending_heal.seen = pending_heal.seen + 1
    pending_heal.since = pending_heal.since or os.time()
    if pending_heal.seen < 3 or os.time() - pending_heal.since < 2 then return end
    pending_heal = nil
    pawn:HealToFull()
    log("respawned after a death save: healed to full")
end
local function hook_tick()   -- Blueprint classes load with the levels that use them: keep trying
    if hooks_left == 0 then return end
    for _, h in ipairs(HOOKS) do
        if not h.done then
            local f = StaticFindObject(h.fn)
            if f and f:IsValid() then
                h.done = true
                hooks_left = hooks_left - 1
                local pre = h.pre and function(...) if not rando_on() then return end local ok, err = pcall(h.pre, ...); if not ok then log(h.fn .. ": " .. tostring(err)) end end
                    or function() end
                local post = h.post and function(...) if not rando_on() then return end local ok, err = pcall(h.post, ...); if not ok then log(h.fn .. ": " .. tostring(err)) end end
                local ok, err = pcall(RegisterHook, h.fn, pre, post)
                log((ok and "hooked " or "hook failed: ") .. h.fn .. (ok and "" or (" " .. tostring(err))))
            end
        end
    end
end

-- ------------------------------------------------------------------ save binding
-- A seed applies to one save only: the save that was NEW (empty inventory) when first loaded with the seed installed.
-- That save gets the seed's tag in its named save data (QDRandoSeed); from then on the mod is active only while a save
-- with that same tag is loaded. Any other save (an existing playthrough, a save made for another seed) is left
-- alone: no swaps, no items, the shop as shipped.
local function seed_tag()
    local h = 5381
    for i = 1, #(seed_name or "") do h = (h * 33 + seed_name:byte(i)) % 2147483629 end
    return h + 1
end
local bind_cache = { pawn = nil, state = nil }
local function read_tag(save)
    local tag
    save.NamedSaveData:ForEach(function(k, v) if k:get():ToString() == "QDRandoSeed" then tag = v:get() end end)
    return tag
end
local function inventory_empty(save)
    local n = 0
    save.InventoryContents:ForEach(function() n = n + 1 end)
    return n == 0
end
local function write_status(text)
    local f = io.open(DATA_DIR .. "rando_status.txt", "w")
    if f then f:write(text .. "\n") f:close() end
end
rando_state = function()
    if not seed_name then return "off" end
    local pawn = FindFirstOf("FS_PlayerChar_C")
    if not pawn or not pawn:IsValid() then return nil end
    local pname = pawn:GetFullName()
    if bind_cache.pawn == pname and bind_cache.state then return bind_cache.state end
    local save = active_save()
    if not save then return nil end
    local ok, tag = pcall(read_tag, save)
    if not ok then return nil end
    local want = seed_tag()
    local state, why
    if tag == want then state, why = "on", "save bound to seed " .. seed_name
    elseif tag ~= nil then state, why = "off", "this save belongs to another seed: not randomized"
    else
        local okE, empty = pcall(inventory_empty, save)
        -- bind_any_save.txt in the data folder binds the next save loaded even if it is not new (a run started before
        -- saves were bound); the file is removed once used
        local force = read_file(DATA_DIR .. "bind_any_save.txt") ~= nil
        if (okE and empty) or force then
            local okW, errW = pcall(function() save.NamedSaveData:Add(FName("QDRandoSeed"), want) end)
            if okW then
                state, why = "on", (force and "save bound by request" or "new save") .. ": bound to seed " .. seed_name
                if force then os.remove(DATA_DIR .. "bind_any_save.txt") end
                -- write it to disk now, so the binding survives quitting before the first rest
                pcall(function()
                    local sf = StaticFindObject("/Game/Blueprints/SaveSystem/SaveFunctions.Default__SaveFunctions_C")
                    if sf and sf:IsValid() then sf:SaveGameToDisk(pawn) end
                end)
            else state, why = "off", "could not bind this save: " .. tostring(errW) end
        else state, why = "off", "existing save without a seed: not randomized (start a new save to play the seed)" end
    end
    bind_cache.pawn, bind_cache.state = pname, state
    log(why); write_status(why)
    return state
end
local function bind_tick()
    local st = rando_state()
    if st == nil or #spawn_queue == 0 then return end
    local q = spawn_queue; spawn_queue = {}
    if st ~= "on" then return end
    for _, path in ipairs(q) do
        local o = StaticFindObject(path)
        if o and o:IsValid() then local ok, err = pcall(on_pickup_spawned, o); if not ok then log("queued pickup: " .. tostring(err)) end end
    end
    log(string.format("applied the seed to %d pickups that loaded before the save", #q))
end

-- ------------------------------------------------------------------ start
load_seed()
load_given()
NotifyOnNewObject("/Game/Blueprints/ItemPickup_Base.ItemPickup_Base_C", function(obj)
    local okc, errc = pcall(swap_at_creation, obj)
    if not okc then log("swap at creation: " .. tostring(errc)) end
    ExecuteWithDelay(50, function() ExecuteInGameThread(function()
        local ok, err = pcall(on_pickup_spawned, obj)
        if not ok then log("spawn handler: " .. tostring(err)) end
    end) end)
end)
local tick = 0
LoopAsync(1000, function()
    tick = tick + 1
    ExecuteInGameThread(function() local ok, err = pcall(bind_tick); if not ok then log("binding: " .. tostring(err)) end end)
    ExecuteInGameThread(poll_inbox)
    if not start_done then ExecuteInGameThread(give_start) end
    if pending_heal then ExecuteInGameThread(function() local ok, err = pcall(heal_tick); if not ok then pending_heal = nil; log("heal: " .. tostring(err)) end end) end
    if akunra_no_boost and not hooked_dash then ExecuteInGameThread(hook_dash_count) end
    if hooks_left > 0 and (tick < 600 or tick % 10 == 0) then ExecuteInGameThread(hook_tick) end
    if STAND_INS and (next(stand_ins) or next(pending_stand_ins)) then ExecuteInGameThread(function() local ok, err = pcall(stand_in_tick); if not ok then log("stand-in: " .. tostring(err)) end end) end
    if tick % 3 == 0 then ExecuteInGameThread(function() local ok, err = pcall(patch_dialogues); if not ok and tick % 60 == 0 then log("hints: " .. tostring(err)) end end) end
    if tick % 2 == 0 then ExecuteInGameThread(function() local ok, err = pcall(shop_tick); if not ok then log("shop: " .. tostring(err)) end end) end
    if tick % 3 == 1 then ExecuteInGameThread(function() if not rando_on() then return end local ok, err = pcall(npc_preview_tick); if not ok and tick % 60 == 1 then log("npc preview: " .. tostring(err)) end end) end
    return false
end)
RegisterKeyBind(Key.F8, { ModifierKey.CONTROL }, function()
    placements, by_spawn, by_spawner, by_evolve, by_shop, shop_level = {}, {}, {}, {}, {}, {}
    shop_unit, shop_reported = {}, {}
    bind_cache = { pawn = nil, state = nil }
    load_seed()
end)
log("loaded")
