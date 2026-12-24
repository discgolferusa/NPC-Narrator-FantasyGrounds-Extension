-- Protocol helpers for the NPC Narrator Fantasy Grounds extension.
-- Fantasy Grounds exposes this file as the NpcNarratorProtocol script package,
-- so helpers are declared as plain functions. Unit tests also get a table.

MAX_TURN_CHARS = 800
DEFAULT_BASE = "https://www.npcnarrator.com"

function trim(value)
  return (tostring(value or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

function encode(value)
  local text = tostring(value or "")
  return (text:gsub("([^A-Za-z0-9%-_%.~])", function(char)
    return string.format("%%%02X", string.byte(char))
  end))
end

function readCallback(first, second)
  -- FG 4.2+ CoreRPG uses callback(url, response). Older notes used callback(response).
  if type(second) == "string" then
    return second
  end
  if type(first) == "string" then
    return first
  end
  return nil
end

function parseCommand(sParams)
  local text = trim(sParams)
  if text == "" then
    return { action = "help", rest = "" }
  end
  local action, rest = string.match(text, "^(%S+)%s*(.*)$")
  action = string.lower(action or "")
  rest = trim(rest)
  if action == "bind"
    or action == "unbind"
    or action == "npcs"
    or action == "talk"
    or action == "knowledge"
    or action == "base" then
    return { action = action, rest = rest }
  end
  return { action = "help", rest = text }
end

function parseTalk(rest)
  local npcId, spoken = string.match(rest or "", "^(%S+)%s+(.+)$")
  if not npcId or not spoken then
    return nil, nil
  end
  spoken = trim(spoken)
  if #spoken > MAX_TURN_CHARS then
    spoken = string.sub(spoken, 1, MAX_TURN_CHARS)
  end
  return npcId, spoken
end

function normalizeBase(base)
  local text = trim(base)
  if text == "" then
    text = DEFAULT_BASE
  end
  return (text:gsub("/+$", ""))
end

function bindPath(pairingToken, worldId)
  return "/api/fantasygrounds/bind?pairing_token="
    .. encode(pairingToken)
    .. "&world_id="
    .. encode(worldId)
end

function sessionPath(route, sessionToken)
  return "/api/fantasygrounds/"
    .. route
    .. "?session_token="
    .. encode(sessionToken)
end

function talkPath(sessionToken, npcId, playerId, text)
  return sessionPath("npc-turn", sessionToken)
    .. "&npc_id="
    .. encode(npcId)
    .. "&player_id="
    .. encode(playerId)
    .. "&text="
    .. encode(text)
end

function pickReply(payload, raw)
  if type(payload) == "table" then
    local reply = payload.dialogue_text or payload.npc_text or payload.reply or payload.text or payload.message or payload.error
    if reply ~= nil and tostring(reply) ~= "" then
      return tostring(reply)
    end
  end
  if raw ~= nil and tostring(raw) ~= "" then
    return tostring(raw)
  end
  return "No reply."
end

function helpText()
  return "Use /npcnarrator bind CODE, /npcnarrator npcs, /npcnarrator talk NPCID your line, /npcnarrator knowledge, /npcnarrator base URL, or /npcnarrator unbind."
end

-- wasmoon / plain Lua: publish the same helpers as a table.
NpcNarratorProtocol = {
  MAX_TURN_CHARS = MAX_TURN_CHARS,
  DEFAULT_BASE = DEFAULT_BASE,
  trim = trim,
  encode = encode,
  readCallback = readCallback,
  parseCommand = parseCommand,
  parseTalk = parseTalk,
  normalizeBase = normalizeBase,
  bindPath = bindPath,
  sessionPath = sessionPath,
  talkPath = talkPath,
  pickReply = pickReply,
  helpText = helpText,
}
