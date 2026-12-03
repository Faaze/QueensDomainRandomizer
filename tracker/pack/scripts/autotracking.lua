-- Archipelago autotracking: items received set the tracker's items, checked locations clear their sections.
ScriptHost:LoadScript("scripts/autotracking/item_mapping.lua")
ScriptHost:LoadScript("scripts/autotracking/location_mapping.lua")

CUR_INDEX = -1
GOAL_STAGE = { ending1 = 0, ending2 = 1, ending3 = 2, ending4 = 3 }

local function reset_items()
    for _, v in pairs(ITEM_MAPPING) do
        local obj = Tracker:FindObjectForCode(v[1])
        if obj then
            if v[2] == "toggle" then obj.Active = false
            elseif v[2] == "consumable" then obj.AcquiredCount = 0 end
        end
    end
end

local function reset_locations()
    for _, paths in pairs(LOCATION_MAPPING) do
        for _, p in ipairs(paths) do
            local obj = Tracker:FindObjectForCode(p)
            if obj then obj.AvailableChestCount = obj.ChestCount end
        end
    end
end

function onClear(slot_data)
    CUR_INDEX = -1
    reset_items()
    reset_locations()
    QD_AKUNRA_BOOST = not (slot_data and slot_data.akunra == "no_boost") -- no_boost: Akunra is only a sword
    -- combat logic level: Archipelago sends 0/1/2, the tracker bridge the option's name
    local cl = slot_data and slot_data.combat_logic
    QD_COMBAT_LEVEL = ({ [0] = "normal", [1] = "relaxed", [2] = "off" })[cl] or (type(cl) == "string" and cl) or "normal"
    if qd_mark_dirty then qd_mark_dirty() end
    -- logic level: standard (shortcuts in logic) unless the seed says casual; a manual tracker keeps the toggle as set
    if slot_data and slot_data.logic_level ~= nil then
        local t = Tracker:FindObjectForCode("logic_standard")
        if t then t.Active = not (slot_data.logic_level == 1 or slot_data.logic_level == "casual") end
    end
    if slot_data and slot_data.goal then
        local goal = Tracker:FindObjectForCode("goal")
        if goal then goal.CurrentStage = GOAL_STAGE[slot_data.goal] or 0 end
    end
    qd_mark_dirty()
end

function onItem(index, item_id, item_name, player_number)
    if index <= CUR_INDEX then return end
    CUR_INDEX = index
    local v = ITEM_MAPPING[item_id]
    if not v then return end
    local obj = Tracker:FindObjectForCode(v[1])
    if not obj then return end
    if v[2] == "toggle" then obj.Active = true
    elseif v[2] == "consumable" then obj.AcquiredCount = obj.AcquiredCount + (v[3] or obj.Increment) end -- v[3]: a treasure's sell value
    qd_mark_dirty()
end

function onLocation(location_id, location_name)
    local paths = LOCATION_MAPPING[location_id]
    if not paths then return end
    for _, p in ipairs(paths) do
        local obj = Tracker:FindObjectForCode(p)
        if obj then obj.AvailableChestCount = obj.AvailableChestCount - 1 end
    end
end

Archipelago:AddClearHandler("clear handler", onClear)
Archipelago:AddItemHandler("item handler", onItem)
Archipelago:AddLocationHandler("location handler", onLocation)

-- Local bridge (UAT) for seeds made with the standalone generator: tools/QDTrackerBridge.ps1 reads the game mod's
-- pickups.jsonl and the seed, and serves three variables on ws://localhost:65399:
--   goal    "ending1".."ending4"
--   akunra  "altar" or "no_boost"
--   items   item ids received so far, in order (start inventory first)
--   checked location ids collected
-- Each update rebuilds the tracker state from scratch, the same way an Archipelago reconnect does.
if ScriptHost.AddVariableWatch then
    local function apply_uat(store)
        local goal = store:ReadVariable("goal")
        onClear({ goal = goal, akunra = store:ReadVariable("akunra"), logic_level = store:ReadVariable("logic"), combat_logic = store:ReadVariable("combat") })
        local items = store:ReadVariable("items")
        if type(items) == "table" then
            local i = 0
            for _, id in ipairs(items) do onItem(i, id) i = i + 1 end
        end
        local checked = store:ReadVariable("checked")
        if type(checked) == "table" then
            for _, id in ipairs(checked) do onLocation(id) end
        end
    end
    ScriptHost:AddVariableWatch("qd_bridge", { "goal", "akunra", "logic", "combat", "items", "checked" }, function(store, changed) apply_uat(store) end)
end
