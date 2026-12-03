-- Location logic. Same rules as the generator: every requirement is a list of alternatives, each a list of
-- terms that must all hold. Terms are item/flag tokens, "Name>=N" counts, or "Dash>=N" (Wind Gems, which only
-- count once Holy Sword Endu is held). Events (bosses, seals, puzzle steps) count as done as soon as they are
-- reachable, the same way the generator treats them.

-- AltRoutes: movement-only shortcuts (4 dashes into Deimpo, a dash into the secret underground zones...). With the
-- "Standard logic" toggle on they count like anything else; with it off (casual), what only they open shows as a
-- sequence break (yellow).
local flags = {}
local flags_strict, flags_alt = {}, {}
local alt = false
local combat_free = false   -- second pass: fights count as doable whatever your strength (a sequence break)
local dirty = true
-- Combat logic level from the seed (normal / relaxed / off); a manual tracker uses normal.
QD_COMBAT_LEVEL = QD_COMBAT_LEVEL or "normal"

local function standard_logic()
    local o = Tracker:FindObjectForCode("logic_standard")
    return o ~= nil and o.Active == true
end

local function count_of(code)
    return Tracker:ProviderCountForCode(code)
end

local function has_token(t)
    if t == "AltRoutes" then return alt end
    if flags[t] then return true end
    local prov = QD_PROVIDERS[t]
    if not prov then return false end
    for _, code in ipairs(prov) do
        if count_of(code) > 0 then return true end
    end
    return false
end

local function weighted(name)
    local total = 0
    for _, pair in ipairs(QD_WEIGHTS[name] or {}) do
        total = total + count_of(pair[1]) * pair[2]
    end
    return total
end

local term_met

-- Fight<n>[_<meat>_<chicken>_<fish>_<weapon class>]: the combat strength a fight rated n needs, capped at what the
-- unrandomized game gives you by that fight (same table as randomizer/lib/rules.mjs COMBAT)
local function fight_met(n, cap)
    if combat_free then return true end
    local level = (QD_COMBAT or {})[QD_COMBAT_LEVEL] or (QD_COMBAT or {})["normal"] or {}
    for _, x in ipairs(level["n" .. n] or {}) do
        local w = string.match(x, "^WeaponT(%d)$")
        if w then
            local k = tonumber(w)
            if cap then k = math.min(k, cap.W) end
            if k >= 2 and not has_token("WeaponT" .. k) then return false end
        else
            local name, c = string.match(x, "^(%w+)>=(%d+)$")
            c = tonumber(c)
            if cap and cap[name] then c = math.min(c, cap[name]) end
            if c > 0 and not term_met(name .. ">=" .. c) then return false end
        end
    end
    return true
end

term_met = function(t)
    local fn, m, c, f, w = string.match(t, "^Fight(%d)_(%d+)_(%d+)_(%d+)_(%d)$")
    if fn then return fight_met(fn, { Meat = tonumber(m), Chicken = tonumber(c), Fish = tonumber(f), W = tonumber(w) }) end
    local fn2 = string.match(t, "^Fight(%d)$")
    if fn2 then return fight_met(fn2, nil) end
    local name, n = string.match(t, "^(%w+)>=(%d+)$")
    if name then
        n = tonumber(n)
        if name == "Dash" then
            if has_token("AkunraDashes") and QD_AKUNRA_BOOST ~= false then return n <= 10 end -- Akunra held: exactly 10 dashes
            if not has_token("FlyingSword") then return false end
        end
        return weighted(name) >= n
    end
    return has_token(t)
end

local function rule_met(rule)
    for _, clause in ipairs(rule) do
        local ok = true
        for _, t in ipairs(clause) do
            if not term_met(t) then ok = false break end
        end
        if ok then return true end
    end
    return false
end

local function compute_flags()
    flags = {}
    local grew = true
    while grew do
        grew = false
        for _, ev in ipairs(QD_EVENTS) do
            local missing = false
            for _, f in ipairs(ev.f) do if not flags[f] then missing = true break end end
            if missing and rule_met(ev.r) then
                for _, f in ipairs(ev.f) do flags[f] = true end
                grew = true
            end
        end
    end
    return flags
end

local function refresh()
    if not dirty then return end
    local std = standard_logic()
    alt = std; combat_free = false; flags_strict = compute_flags()
    alt = true; combat_free = true; flags_alt = compute_flags()
    dirty = false
end

function qd_mark_dirty()
    dirty = true
end

-- access rule used by every location: "$qd_access|<rule number>"
function qd_access(index)
    refresh()
    local rule = QD_RULES[tonumber(index)]
    alt = standard_logic(); combat_free = false; flags = flags_strict
    if rule_met(rule) then return AccessibilityLevel.Normal end
    alt = true; combat_free = true; flags = flags_alt
    if rule_met(rule) then return AccessibilityLevel.SequenceBreak end
    return AccessibilityLevel.None
end

function qd_goal_met()
    refresh()
    alt = standard_logic(); combat_free = false; flags = flags_strict
    local stage = Tracker:FindObjectForCode("goal")
    local key = "ending" .. tostring((stage and stage.CurrentStage or 0) + 1)
    return rule_met(QD_GOALS[key])
end

ScriptHost:AddWatchForCode("qd_logic_items", "*", function() qd_mark_dirty() end)
