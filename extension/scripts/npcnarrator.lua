-- Fantasy Grounds Unity can only HTTP GET through Interface.openURL.
-- Session tokens travel as query parameters because custom headers are unavailable.
-- Slash handlers receive (_, sParams). CoreRPG openURL callbacks receive (_, sResponse).

local BASE_PATH = "npcnarrator.base"
local SESSION_PATH = "npcnarrator.session"
local CAMPAIGN_PATH = "npcnarrator.campaign"

local function chat(text)
  local message = tostring(text or "")
  if ChatManager and ChatManager.SystemMessage then
    ChatManager.SystemMessage(message)
  else
    Comm.addChatMessage({ text = message, sender = "NPC Narrator" })
  end
  if Debug and Debug.console then
    Debug.console("NPC Narrator: " .. message)
  end
end

local function tableChat(text)
  Comm.addChatMessage({ text = tostring(text or ""), sender = "NPC Narrator" })
end

local function currentBase()
  return NpcNarratorProtocol.normalizeBase(DB.getValue(BASE_PATH, NpcNarratorProtocol.DEFAULT_BASE))
end

local function currentSession()
  return NpcNarratorProtocol.trim(DB.getValue(SESSION_PATH, ""))
end

local function worldId()
  if User.getUsername then
    local username = NpcNarratorProtocol.trim(User.getUsername())
    if username ~= "" then
      return username
    end
  end
  return "fantasygrounds"
end

local function playerId()
  local identity = User.getCurrentIdentity and User.getCurrentIdentity() or nil
  identity = NpcNarratorProtocol.trim(identity)
  if identity ~= "" then
    return identity
  end
  return worldId()
end

local function requireHost()
  if Session.IsHost then
    return true
  end
  chat("Only the Fantasy Grounds host can use NPC Narrator.")
  return false
end

local function get(path, callback)
  Interface.openURL(currentBase() .. path, function(first, second)
    callback(NpcNarratorProtocol.readCallback(first, second))
  end)
end

local function decode(response)
  if not response or response == "" then
    return nil
  end
  return Utility.decodeJSON(response)
end

function onInit()
  Comm.registerSlashHandler("npcnarrator", processCommand, "[bind CODE|npcs|talk NPCID text|knowledge|base URL|unbind]")
  chat("NPC Narrator loaded. " .. NpcNarratorProtocol.helpText())
end

function processCommand(_, sParams)
  if not requireHost() then
    return
  end

  local parsed = NpcNarratorProtocol.parseCommand(sParams)
  if parsed.action == "bind" then
    bind(parsed.rest)
  elseif parsed.action == "unbind" then
    unbind()
  elseif parsed.action == "talk" then
    talk(parsed.rest)
  elseif parsed.action == "npcs" then
    listNpcs()
  elseif parsed.action == "knowledge" then
    showKnowledge()
  elseif parsed.action == "base" then
    setBase(parsed.rest)
  else
    chat(NpcNarratorProtocol.helpText())
  end
end

function setBase(rest)
  if rest == "" then
    chat("Current base URL: " .. currentBase())
    return
  end
  DB.setValue(BASE_PATH, "string", NpcNarratorProtocol.normalizeBase(rest))
  chat("NPC Narrator base URL set to " .. currentBase() .. ".")
end

function unbind()
  DB.setValue(SESSION_PATH, "string", "")
  DB.setValue(CAMPAIGN_PATH, "string", "")
  chat("NPC Narrator unbound.")
end

function bind(code)
  if code == nil or code == "" then
    chat("Paste the pairing code after /npcnarrator bind.")
    return
  end
  get(NpcNarratorProtocol.bindPath(code, worldId()), function(response)
    local data = decode(response)
    if data and data.session_token then
      DB.setValue(SESSION_PATH, "string", data.session_token)
      DB.setValue(CAMPAIGN_PATH, "string", tostring(data.campaign_id or ""))
      chat("Bound to campaign " .. tostring(data.campaign_id) .. ".")
    else
      chat("Bind failed. Generate a new pairing code in the GM console.")
    end
  end)
end

function listNpcs()
  local sessionToken = currentSession()
  if sessionToken == "" then
    chat("Bind first with /npcnarrator bind CODE.")
    return
  end
  get(NpcNarratorProtocol.sessionPath("npcs", sessionToken), function(response)
    local data = decode(response)
    if not data or not data.npcs then
      chat("Could not list NPCs.")
      return
    end
    for _, npc in ipairs(data.npcs) do
      chat((npc.name or npc.id) .. " [" .. tostring(npc.id) .. "]")
    end
  end)
end

function showKnowledge()
  local sessionToken = currentSession()
  if sessionToken == "" then
    chat("Bind first with /npcnarrator bind CODE.")
    return
  end
  get(NpcNarratorProtocol.sessionPath("knowledge", sessionToken), function(response)
    local data = decode(response)
    if not data then
      chat("Could not load the party knowledge board.")
      return
    end
    local rows = data.knowledge or {}
    if #rows == 0 then
      chat("No party-visible knowledge yet.")
      return
    end
    for _, row in ipairs(rows) do
      chat((row.name or row.id or "Knowledge") .. ": " .. tostring(row.player_text or row.summary or ""))
    end
  end)
end

function talk(rest)
  local sessionToken = currentSession()
  if sessionToken == "" then
    chat("Bind first with /npcnarrator bind CODE.")
    return
  end
  local npcId, text = NpcNarratorProtocol.parseTalk(rest)
  if not npcId or not text then
    chat("Use /npcnarrator talk NPCID your line.")
    return
  end
  chat("Asking " .. npcId .. "...")
  get(NpcNarratorProtocol.talkPath(sessionToken, npcId, playerId(), text), function(response)
    local data = decode(response)
    tableChat(NpcNarratorProtocol.pickReply(data, response))
  end)
end
