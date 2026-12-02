-- Minimal JSON decoder (objects, arrays, strings, numbers, true/false/null).
local json = {}

local function skip(s, i)
    local _, e = s:find("^[ \n\r\t]*", i)
    return e + 1
end

local decode_value

local escapes = { ['"'] = '"', ['\\'] = '\\', ['/'] = '/', b = '\b', f = '\f', n = '\n', r = '\r', t = '\t' }

local function decode_string(s, i)
    local out, j = {}, i + 1
    while true do
        local c = s:sub(j, j)
        if c == '"' then return table.concat(out), j + 1 end
        if c == '\\' then
            local n = s:sub(j + 1, j + 1)
            if n == 'u' then
                local code = tonumber(s:sub(j + 2, j + 5), 16)
                out[#out + 1] = code < 128 and string.char(code) or utf8.char(code)
                j = j + 6
            else
                out[#out + 1] = escapes[n] or n
                j = j + 2
            end
        else
            out[#out + 1] = c
            j = j + 1
        end
        if j > #s then error("unterminated string") end
    end
end

function decode_value(s, i)
    i = skip(s, i)
    local c = s:sub(i, i)
    if c == '{' then
        local obj = {}
        i = skip(s, i + 1)
        if s:sub(i, i) == '}' then return obj, i + 1 end
        while true do
            local k
            k, i = decode_string(s, skip(s, i))
            i = skip(s, i) + 1 -- ':'
            obj[k], i = decode_value(s, i)
            i = skip(s, i)
            local d = s:sub(i, i)
            i = i + 1
            if d == '}' then return obj, i end
        end
    elseif c == '[' then
        local arr = {}
        i = skip(s, i + 1)
        if s:sub(i, i) == ']' then return arr, i + 1 end
        while true do
            arr[#arr + 1], i = decode_value(s, i)
            i = skip(s, i)
            local d = s:sub(i, i)
            i = i + 1
            if d == ']' then return arr, i end
        end
    elseif c == '"' then
        return decode_string(s, i)
    elseif s:find("^true", i) then return true, i + 4
    elseif s:find("^false", i) then return false, i + 5
    elseif s:find("^null", i) then return nil, i + 4
    else
        local num = s:match("^-?%d+%.?%d*[eE]?[-+]?%d*", i)
        return tonumber(num), i + #num
    end
end

function json.decode(s)
    local v = decode_value(s, 1)
    return v
end

return json
