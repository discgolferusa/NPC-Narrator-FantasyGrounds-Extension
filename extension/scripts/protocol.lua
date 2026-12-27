-- Protocol helpers for the NPC Narrator Fantasy Grounds extension.
-- Fantasy Grounds exposes this file as the NpcNarratorProtocol script package,
-- so helpers are declared as plain functions. Unit tests also get a table.

MAX_TURN_CHARS = 800
DEFAULT_BASE = "https://www.npcnarrator.com"
OOB_TYPE = "npcnarrator"
POLL_INTERVAL_MS = 1500
REQUEST_TIMEOUT_MS = 15000

HOST_ACTIONS = {
  bind = true,
  unbind = true,
  base = true,
  maps = true,
  character = true,
  unmap = true,
  create = true,
  harvest = true,
}

PLAYER_ACTIONS = {
  talk = true,
  whisper = true,
  npcs = true,
  knowledge = true,
  status = true,
  whoami = true,
  help = true,
}

function trim(value)
  local kind = type(value)
  if kind ~= "string" and kind ~= "number" then
    return ""
  end
  return (tostring(value):gsub("^%s+", ""):gsub("%s+$", ""))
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

function isHostSession(isHost, isLocal)
  return isHost == true or isLocal == true
end

function parseCommand(sParams)
  local text = trim(sParams)
  if text == "" then
    return { action = "help", rest = "" }
  end
  local action, rest = string.match(text, "^(%S+)%s*(.*)$")
  action = string.lower(action or "")
  rest = trim(rest)
  if HOST_ACTIONS[action] or PLAYER_ACTIONS[action] then
    return { action = action, rest = rest }
  end
  return { action = "help", rest = text }
end

function isHostAction(action)
  return HOST_ACTIONS[string.lower(tostring(action or ""))] == true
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

function unbindPath(sessionToken)
  return sessionPath("unbind", sessionToken)
end

function eventsPath(sessionToken, after)
  return sessionPath("events", sessionToken)
    .. "&after="
    .. encode(tostring(after or 0))
end

function sceneAccessPath(sessionToken, playerId)
  return sessionPath("scene/access", sessionToken)
    .. "&player_id="
    .. encode(playerId)
end

function talkPath(sessionToken, npcId, playerId, text, opts)
  opts = opts or {}
  local path = sessionPath("npc-turn", sessionToken)
    .. "&npc_id="
    .. encode(npcId)
    .. "&player_id="
    .. encode(playerId)
    .. "&text="
    .. encode(text)
  if opts.visibility and trim(opts.visibility) ~= "" then
    path = path .. "&visibility=" .. encode(opts.visibility)
  end
  if opts.location_id and trim(opts.location_id) ~= "" then
    path = path .. "&location_id=" .. encode(opts.location_id)
  end
  if opts.party_id and trim(opts.party_id) ~= "" then
    path = path .. "&party_id=" .. encode(opts.party_id)
  end
  if opts.request_id and trim(opts.request_id) ~= "" then
    path = path .. "&request_id=" .. encode(opts.request_id)
  end
  return path
end

function createNpcPath(sessionToken, name, opts)
  opts = opts or {}
  local path = sessionPath("npcs/create", sessionToken) .. "&name=" .. encode(name)
  if opts.role and trim(opts.role) ~= "" then
    path = path .. "&role=" .. encode(opts.role)
  end
  if opts.location_id and trim(opts.location_id) ~= "" then
    path = path .. "&location_id=" .. encode(opts.location_id)
  end
  return path
end

function createLocationPath(sessionToken, name, opts)
  opts = opts or {}
  local path = sessionPath("locations/create", sessionToken) .. "&name=" .. encode(name)
  if opts.type and trim(opts.type) ~= "" then
    path = path .. "&type=" .. encode(opts.type)
  end
  if opts.summary and trim(opts.summary) ~= "" then
    path = path .. "&summary=" .. encode(opts.summary)
  end
  return path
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

function turnLines(payload)
  local lines = {}
  if type(payload) ~= "table" then
    return lines
  end
  local narration = trim(payload.narration_text or "")
  local dialogue = trim(payload.dialogue_text or payload.npc_text or "")
  if narration ~= "" then
    table.insert(lines, { kind = "narration", text = narration })
  end
  if dialogue ~= "" then
    table.insert(lines, { kind = "dialogue", text = dialogue, speaker = payload.npc_name or payload.npc_id or "NPC" })
  end
  if #lines == 0 then
    table.insert(lines, { kind = "dialogue", text = pickReply(payload, nil), speaker = payload.npc_name or "NPC" })
  end
  return lines
end

function matchCatalogId(name, rows)
  local want = string.lower(trim(name))
  if want == "" or type(rows) ~= "table" then
    return nil
  end
  for _, row in ipairs(rows) do
    local id = trim(row.id or "")
    local label = trim(row.name or "")
    if string.lower(id) == want or string.lower(label) == want then
      return id ~= "" and id or label
    end
  end
  return nil
end

function resolveMappedId(override, name, rows)
  local mapped = trim(override or "")
  if mapped ~= "" then
    return mapped
  end
  return matchCatalogId(name, rows)
end

function knowledgeLines(payload)
  local lines = {}
  if type(payload) ~= "table" then
    return lines
  end
  for _, row in ipairs(payload.knowledge or {}) do
    table.insert(lines, (row.name or row.title or row.id or "Knowledge") .. ": " .. tostring(row.player_text or row.summary or row.body or ""))
  end
  for _, row in ipairs(payload.threads or {}) do
    table.insert(lines, "Thread · " .. (row.name or row.id or "Thread") .. ": " .. tostring(row.player_text or row.summary or ""))
  end
  for _, row in ipairs(payload.clocks or {}) do
    local filled = row.filled or row.Filled
    local size = row.size or row.Size
    local progress = ""
    if filled ~= nil and size ~= nil then
      progress = " (" .. tostring(filled) .. "/" .. tostring(size) .. ")"
    end
    table.insert(lines, "Clock · " .. (row.name or row.id or "Clock") .. progress .. ": " .. tostring(row.player_text or row.summary or ""))
  end
  return lines
end

function harvestBundle(worldId, worldLabel, journals, actors, scenes, campaignId, items, quests, notes)
  campaignId = trim(campaignId)
  items = items or {}
  quests = quests or {}
  notes = notes or {}
  return {
    schema_version = 1,
    provider = "fantasygrounds",
    adapter_version = "1.2.0",
    world_id = worldId or "fantasygrounds",
    world_label = worldLabel or worldId or "Fantasy Grounds",
    destination = campaignId ~= "" and "existing" or "create_new",
    campaign_id = campaignId ~= "" and campaignId or nil,
    source_kind = "vtt_world",
    journals = journals or {},
    actors = actors or {},
    scenes = scenes or {},
    items = items,
    quests = quests,
    notes = notes,
    meta = {
      journal_count = #(journals or {}),
      actor_count = #(actors or {}),
      scene_count = #(scenes or {}),
      item_count = #items,
      quest_count = #quests,
      note_count = #notes,
      warnings = { "Harvested names only. Upload this file on the NPC Narrator import page." },
    },
  }
end

function helpText()
  return "Players: /npcnarrator talk NPC your line, whisper NPC your line, npcs, knowledge, whoami, status. Host: bind CODE, unbind, maps, character PLAYERID, unmap, create npc|location, harvest, base URL."
end

-- wasmoon / plain Lua: publish the same helpers as a table.
NpcNarratorProtocol = {
  MAX_TURN_CHARS = MAX_TURN_CHARS,
  DEFAULT_BASE = DEFAULT_BASE,
  OOB_TYPE = OOB_TYPE,
  POLL_INTERVAL_MS = POLL_INTERVAL_MS,
  REQUEST_TIMEOUT_MS = REQUEST_TIMEOUT_MS,
  trim = trim,
  encode = encode,
  readCallback = readCallback,
  isHostSession = isHostSession,
  parseCommand = parseCommand,
  isHostAction = isHostAction,
  parseTalk = parseTalk,
  normalizeBase = normalizeBase,
  bindPath = bindPath,
  sessionPath = sessionPath,
  unbindPath = unbindPath,
  eventsPath = eventsPath,
  sceneAccessPath = sceneAccessPath,
  talkPath = talkPath,
  createNpcPath = createNpcPath,
  createLocationPath = createLocationPath,
  pickReply = pickReply,
  turnLines = turnLines,
  matchCatalogId = matchCatalogId,
  resolveMappedId = resolveMappedId,
  knowledgeLines = knowledgeLines,
  harvestBundle = harvestBundle,
  helpText = helpText,
}
