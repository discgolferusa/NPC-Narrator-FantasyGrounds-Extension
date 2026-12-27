-- Fantasy Grounds Unity can only HTTP GET through Interface.openURL.
-- Session tokens stay on the host. Players send OOB requests; the host performs HTTP
-- and delivers chat. Session.IsHost is false in local mode, so GM commands also
-- treat Session.IsLocal as host.

local BASE_PATH = "npcnarrator.base"
local SESSION_PATH = "npcnarrator.session"
local CAMPAIGN_PATH = "npcnarrator.campaign"
local AFTER_PATH = "npcnarrator.after"
local MAP_ROOT = "npcnarrator.map"

local pollArmed = false
local requestSeq = 0
local catalogs = { npcs = {}, locations = {}, party = {} }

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

local function isHost()
  return NpcNarratorProtocol.isHostSession(Session.IsHost, Session.IsLocal)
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

local function currentIdentity()
  local identity = User.getCurrentIdentity and User.getCurrentIdentity() or nil
  identity = NpcNarratorProtocol.trim(identity)
  if identity ~= "" then
    return identity
  end
  return worldId()
end

local function nextRequestId()
  requestSeq = requestSeq + 1
  return "fg-" .. tostring(requestSeq) .. "-" .. currentIdentity()
end

local function currentUsername()
  if User.getUsername then
    return NpcNarratorProtocol.trim(User.getUsername())
  end
  return currentIdentity()
end

local function mapValue(kind, key)
  key = NpcNarratorProtocol.trim(key)
  if key == "" then
    return ""
  end
  return NpcNarratorProtocol.trim(DB.getValue(MAP_ROOT .. "." .. kind .. "." .. key, ""))
end

local function setMapValue(kind, key, value)
  key = NpcNarratorProtocol.trim(key)
  if key == "" then
    return
  end
  DB.setValue(MAP_ROOT .. "." .. kind .. "." .. key, "string", NpcNarratorProtocol.trim(value))
end

local function currentMapName()
  if ImageManager and ImageManager.getActiveImages then
    local images = ImageManager.getActiveImages() or {}
    for _, image in ipairs(images) do
      local name = image
      if type(image) ~= "string" and DB.getValue then
        name = DB.getValue(image, "name", "")
      end
      name = NpcNarratorProtocol.trim(name)
      if name ~= "" then
        return name
      end
    end
  end
  return ""
end

local function selectedNpcName()
  if CombatManager and CombatManager.getCombatantNodes then
    local nodes = CombatManager.getCombatantNodes() or {}
    for _, node in pairs(nodes) do
      local name = NpcNarratorProtocol.trim(DB.getValue(node, "name", ""))
      if name ~= "" then
        return name
      end
    end
  end
  return ""
end

local function partyCharacterName()
  if PartyManager and PartyManager.getPartyNodes then
    local identity = currentIdentity()
    for _, node in pairs(PartyManager.getPartyNodes() or {}) do
      local name = NpcNarratorProtocol.trim(DB.getValue(node, "name", ""))
      if name ~= "" and (name == identity or DB.getValue(node, "identity", "") == identity) then
        return name
      end
    end
  end
  return currentIdentity()
end

local function deliver(text, sender, whisper, recipients)
  local message = {
    text = tostring(text or ""),
    sender = sender or "NPC Narrator",
  }
  if whisper then
    message.secret = true
    message.recipients = recipients
  end
  if Comm.deliverChatMessage then
    Comm.deliverChatMessage(message)
  else
    Comm.addChatMessage(message)
  end
end

local function get(path, callback)
  local finished = false
  local function finish(response)
    if finished then
      return
    end
    finished = true
    callback(response)
  end
  Interface.openURL(currentBase() .. path, function(first, second)
    finish(NpcNarratorProtocol.readCallback(first, second))
  end)
  if Timer and Timer.setTimer then
    Timer.setTimer(function()
      if not finished then
        finish(nil)
        chat("NPC Narrator request timed out. Fantasy Grounds hides failed HTTP calls.")
      end
    end, NpcNarratorProtocol.REQUEST_TIMEOUT_MS)
  end
end

local function decode(response)
  if not response or response == "" then
    return nil
  end
  return Utility.decodeJSON(response)
end

local function requireBound()
  if currentSession() == "" then
    chat("Bind first with /npcnarrator bind CODE.")
    return false
  end
  return true
end

local function refreshCatalogs(done)
  local sessionToken = currentSession()
  if sessionToken == "" then
    done()
    return
  end
  local pending = 3
  local function step()
    pending = pending - 1
    if pending <= 0 then
      done()
    end
  end
  get(NpcNarratorProtocol.sessionPath("npcs", sessionToken), function(response)
    local data = decode(response)
    catalogs.npcs = (data and data.npcs) or catalogs.npcs
    step()
  end)
  get(NpcNarratorProtocol.sessionPath("locations", sessionToken), function(response)
    local data = decode(response)
    catalogs.locations = (data and data.locations) or catalogs.locations
    step()
  end)
  get(NpcNarratorProtocol.sessionPath("party/characters", sessionToken), function(response)
    local data = decode(response)
    catalogs.party = (data and (data.characters or data.party or data)) or catalogs.party
    if catalogs.party.characters then
      catalogs.party = catalogs.party.characters
    end
    step()
  end)
end

local function resolvePlayerId(identity, characterName)
  return NpcNarratorProtocol.resolveMappedId(
    mapValue("player", identity),
    characterName or identity,
    catalogs.party
  ) or characterName or identity
end

local function resolveNpcId(token)
  return NpcNarratorProtocol.resolveMappedId(
    mapValue("npc", token),
    token,
    catalogs.npcs
  ) or token
end

local function resolveLocationId()
  local mapName = currentMapName()
  if mapName == "" then
    return ""
  end
  return NpcNarratorProtocol.resolveMappedId(
    mapValue("location", mapName),
    mapName,
    catalogs.locations
  ) or ""
end

local function applyJournal(payload)
  if type(payload) ~= "table" then
    return
  end
  local title = NpcNarratorProtocol.trim(payload.journalName or payload.title or "NPC Narrator recap")
  local html = tostring(payload.html or "")
  local node = DB.createChild("encounter")
  if node then
    DB.setValue(node, "name", "string", title)
    if DB.setValue then
      DB.setValue(node, "text", "formattedtext", html)
    end
  end
  deliver("Story updated: " .. title, "NPC Narrator")
end

local function applyCaption(payload)
  if type(payload) ~= "table" then
    return
  end
  local narration = NpcNarratorProtocol.trim(payload.narration_text or "")
  local dialogue = NpcNarratorProtocol.trim(payload.dialogue_text or payload.npc_text or "")
  local whisper = string.lower(tostring(payload.visibility or "")) == "whisper"
  if narration ~= "" then
    deliver(narration, "Narrator", whisper, whisper and { currentUsername() } or nil)
  end
  if dialogue ~= "" then
    deliver(dialogue, payload.npc_name or "NPC", whisper, whisper and { currentUsername() } or nil)
  end
end

local function schedulePoll()
  if not isHost() or currentSession() == "" then
    pollArmed = false
    return
  end
  pollArmed = true
  if Timer and Timer.setTimer then
    Timer.setTimer(pollEvents, NpcNarratorProtocol.POLL_INTERVAL_MS)
  else
    pollEvents()
  end
end

function pollEvents()
  if not isHost() then
    pollArmed = false
    return
  end
  local sessionToken = currentSession()
  if sessionToken == "" then
    pollArmed = false
    return
  end
  local after = tonumber(DB.getValue(AFTER_PATH, 0)) or 0
  get(NpcNarratorProtocol.eventsPath(sessionToken, after), function(response)
    local data = decode(response)
    if data and data.events then
      for _, event in ipairs(data.events) do
        local seq = tonumber(event.seq) or after
        if seq > after then
          after = seq
        end
        if event.type == "campaignJournalExport" then
          applyJournal(event.payload)
        elseif event.type == "campaignText" then
          local payload = event.payload
          -- Host talk already printed the GET npc-turn reply. Skip the matching caption events.
          if type(payload) == "table" and NpcNarratorProtocol.trim(payload.source) ~= "fantasygrounds_npc_turn" then
            applyCaption(payload)
          end
        end
      end
      DB.setValue(AFTER_PATH, "number", after)
    end
    schedulePoll()
  end)
end

local function sendOob(payload)
  payload.type = NpcNarratorProtocol.OOB_TYPE
  payload.sender = currentUsername()
  payload.identity = currentIdentity()
  payload.character = partyCharacterName()
  if Comm.deliverOOBMessage then
    Comm.deliverOOBMessage(payload)
  end
end

local function runTurn(request)
  local sessionToken = currentSession()
  local npcId = resolveNpcId(request.npc)
  local playerId = resolvePlayerId(request.identity, request.character)
  local locationId = resolveLocationId()
  local visibility = request.visibility or "chat"
  local whisper = visibility == "whisper"
  local recipients = whisper and { request.sender, currentUsername() } or nil

  local function speak()
    get(NpcNarratorProtocol.sceneAccessPath(sessionToken, playerId), function(accessResponse)
      local access = decode(accessResponse)
      if access and (access.allowed == false or access.access == false) then
        deliver(access.error or access.reason or "That NPC is not available from this scene.", "NPC Narrator", true, { request.sender })
        return
      end
      deliver((request.character or playerId) .. " is speaking...", "NPC Narrator", whisper, recipients)
      get(NpcNarratorProtocol.talkPath(sessionToken, npcId, playerId, request.text, {
        visibility = visibility,
        location_id = locationId,
        request_id = request.request_id,
      }), function(response)
        local data = decode(response)
        if not data then
          deliver("NPC Narrator did not get a reply.", "NPC Narrator", whisper, recipients)
          return
        end
        if data.error then
          deliver(tostring(data.error), "NPC Narrator", whisper, recipients)
          return
        end
        for _, line in ipairs(NpcNarratorProtocol.turnLines(data)) do
          if line.kind == "narration" then
            deliver(line.text, "Narrator", whisper, recipients)
          else
            deliver(line.text, line.speaker or data.npc_name or npcId, whisper, recipients)
          end
        end
      end)
    end)
  end

  refreshCatalogs(speak)
end

function handleOob(msgOOB)
  if not isHost() or type(msgOOB) ~= "table" then
    return
  end
  if currentSession() == "" then
    return
  end
  local action = string.lower(tostring(msgOOB.action or ""))
  if action == "talk" or action == "whisper" then
    runTurn({
      npc = msgOOB.npc,
      text = msgOOB.text,
      identity = msgOOB.identity,
      character = msgOOB.character,
      sender = msgOOB.sender,
      visibility = action == "whisper" and "whisper" or "chat",
      request_id = msgOOB.request_id,
    })
  elseif action == "npcs" then
    get(NpcNarratorProtocol.sessionPath("npcs", currentSession()), function(response)
      local data = decode(response)
      if not data or not data.npcs then
        deliver("Could not list NPCs.", "NPC Narrator", true, { msgOOB.sender })
        return
      end
      for _, npc in ipairs(data.npcs) do
        deliver((npc.name or npc.id) .. " [" .. tostring(npc.id) .. "]", "NPC Narrator", true, { msgOOB.sender })
      end
    end)
  elseif action == "knowledge" then
    get(NpcNarratorProtocol.sessionPath("knowledge", currentSession()), function(response)
      local data = decode(response)
      local lines = NpcNarratorProtocol.knowledgeLines(data)
      if #lines == 0 then
        deliver("No party-visible knowledge yet.", "NPC Narrator", true, { msgOOB.sender })
        return
      end
      for _, line in ipairs(lines) do
        deliver(line, "NPC Narrator", true, { msgOOB.sender })
      end
    end)
  end
end

function onInit()
  Comm.registerSlashHandler("npcnarrator", processCommand, "[talk|whisper|bind|unbind|npcs|knowledge|maps|help]")
  if OOBManager and OOBManager.registerOOBMsgHandler then
    OOBManager.registerOOBMsgHandler(NpcNarratorProtocol.OOB_TYPE, handleOob)
  end
  chat("NPC Narrator loaded. " .. NpcNarratorProtocol.helpText())
  if isHost() and currentSession() ~= "" then
    schedulePoll()
  end
end

function processCommand(_, sParams)
  local parsed = NpcNarratorProtocol.parseCommand(sParams)
  if NpcNarratorProtocol.isHostAction(parsed.action) and not isHost() then
    chat("Only the Fantasy Grounds host can use /npcnarrator " .. parsed.action .. ".")
    return
  end

  if parsed.action == "bind" then
    bind(parsed.rest)
  elseif parsed.action == "unbind" then
    unbind()
  elseif parsed.action == "talk" then
    talk(parsed.rest, "chat")
  elseif parsed.action == "whisper" then
    talk(parsed.rest, "whisper")
  elseif parsed.action == "npcs" then
    listNpcs()
  elseif parsed.action == "knowledge" then
    showKnowledge()
  elseif parsed.action == "base" then
    setBase(parsed.rest)
  elseif parsed.action == "maps" then
    listMaps()
  elseif parsed.action == "character" then
    mapCharacter(parsed.rest)
  elseif parsed.action == "unmap" then
    unmap()
  elseif parsed.action == "status" then
    showStatus()
  elseif parsed.action == "whoami" then
    showWhoami()
  elseif parsed.action == "create" then
    createRecord(parsed.rest)
  elseif parsed.action == "harvest" then
    harvestWorld()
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
  local sessionToken = currentSession()
  local function clearLocal()
    DB.setValue(SESSION_PATH, "string", "")
    DB.setValue(CAMPAIGN_PATH, "string", "")
    DB.setValue(AFTER_PATH, "number", 0)
    pollArmed = false
    chat("NPC Narrator unbound.")
  end
  if sessionToken == "" then
    clearLocal()
    return
  end
  get(NpcNarratorProtocol.unbindPath(sessionToken), function()
    clearLocal()
  end)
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
      DB.setValue(AFTER_PATH, "number", 0)
      chat("Bound to campaign " .. tostring(data.campaign_id) .. ".")
      refreshCatalogs(function()
        schedulePoll()
      end)
    else
      chat("Bind failed. Generate a new pairing code in the GM console.")
    end
  end)
end

function listNpcs()
  if not isHost() then
    sendOob({ action = "npcs" })
    return
  end
  if not requireBound() then
    return
  end
  get(NpcNarratorProtocol.sessionPath("npcs", currentSession()), function(response)
    local data = decode(response)
    if not data or not data.npcs then
      chat("Could not list NPCs.")
      return
    end
    catalogs.npcs = data.npcs
    for _, npc in ipairs(data.npcs) do
      chat((npc.name or npc.id) .. " [" .. tostring(npc.id) .. "]")
    end
  end)
end

function showKnowledge()
  if not isHost() then
    sendOob({ action = "knowledge" })
    return
  end
  if not requireBound() then
    return
  end
  get(NpcNarratorProtocol.sessionPath("knowledge", currentSession()), function(response)
    local data = decode(response)
    local lines = NpcNarratorProtocol.knowledgeLines(data)
    if #lines == 0 then
      chat("No party-visible knowledge yet.")
      return
    end
    for _, line in ipairs(lines) do
      chat(line)
    end
  end)
end

function talk(rest, visibility)
  local npcToken, text = NpcNarratorProtocol.parseTalk(rest)
  if not npcToken or not text then
    chat("Use /npcnarrator " .. (visibility == "whisper" and "whisper" or "talk") .. " NPC your line.")
    return
  end
  if not isHost() then
    sendOob({
      action = visibility == "whisper" and "whisper" or "talk",
      npc = npcToken,
      text = text,
      request_id = nextRequestId(),
    })
    chat("Sent to the host.")
    return
  end
  if not requireBound() then
    return
  end
  runTurn({
    npc = npcToken,
    text = text,
    identity = currentIdentity(),
    character = partyCharacterName(),
    sender = currentUsername(),
    visibility = visibility,
    request_id = nextRequestId(),
  })
end

function listMaps()
  if not requireBound() then
    return
  end
  get(NpcNarratorProtocol.sessionPath("locations", currentSession()), function(response)
    local data = decode(response)
    catalogs.locations = (data and data.locations) or {}
    chat("Current map: " .. (currentMapName() ~= "" and currentMapName() or "(none)"))
    for _, loc in ipairs(catalogs.locations) do
      chat((loc.name or loc.id) .. " [" .. tostring(loc.id) .. "]")
    end
  end)
end

function mapCharacter(rest)
  local playerId = NpcNarratorProtocol.trim(rest)
  if playerId == "" then
    chat("Use /npcnarrator character PLAYERID to map your current identity.")
    return
  end
  setMapValue("player", currentIdentity(), playerId)
  chat("Mapped " .. currentIdentity() .. " to " .. playerId .. ".")
end

function unmap()
  setMapValue("player", currentIdentity(), "")
  local npcName = selectedNpcName()
  if npcName ~= "" then
    setMapValue("npc", npcName, "")
  end
  local mapName = currentMapName()
  if mapName ~= "" then
    setMapValue("location", mapName, "")
  end
  chat("Cleared NPC Narrator mapping for this identity.")
end

function showStatus()
  local bound = currentSession() ~= ""
  chat("NPC Narrator " .. (bound and ("bound to " .. tostring(DB.getValue(CAMPAIGN_PATH, ""))) or "unbound") .. ". Host poll " .. (pollArmed and "on" or "off") .. ".")
end

function showWhoami()
  chat("Identity " .. currentIdentity() .. ", character " .. partyCharacterName() .. ", mapped player " .. (mapValue("player", currentIdentity()) ~= "" and mapValue("player", currentIdentity()) or "(name match)") .. ".")
end

function createRecord(rest)
  if not requireBound() then
    return
  end
  local kind, name = string.match(rest or "", "^(%S+)%s*(.*)$")
  kind = string.lower(kind or "")
  name = NpcNarratorProtocol.trim(name)
  if kind == "npc" then
    if name == "" then
      name = selectedNpcName()
    end
    if name == "" then
      chat("Select an NPC or use /npcnarrator create npc NAME.")
      return
    end
    get(NpcNarratorProtocol.createNpcPath(currentSession(), name, { location_id = resolveLocationId() }), function(response)
      local data = decode(response)
      if data and data.id then
        setMapValue("npc", name, data.id)
        chat("Created Narrator NPC " .. tostring(data.name or data.id) .. " and mapped " .. name .. ".")
      else
        chat((data and data.error) or "Could not create that NPC.")
      end
    end)
  elseif kind == "location" then
    if name == "" then
      name = currentMapName()
    end
    if name == "" then
      chat("Open a map or use /npcnarrator create location NAME.")
      return
    end
    get(NpcNarratorProtocol.createLocationPath(currentSession(), name, { type = "map" }), function(response)
      local data = decode(response)
      if data and data.id then
        setMapValue("location", name, data.id)
        chat("Created Narrator location " .. tostring(data.name or data.id) .. " and mapped " .. name .. ".")
      else
        chat((data and data.error) or "Could not create that location.")
      end
    end)
  else
    chat("Use /npcnarrator create npc NAME or /npcnarrator create location NAME.")
  end
end

local function recordName(node)
  if type(node) == "string" then
    return NpcNarratorProtocol.trim(DB.getValue(node, "name", node))
  end
  return NpcNarratorProtocol.trim(DB.getValue(node, "name", ""))
end

local function recordText(node, fallback)
  local text = NpcNarratorProtocol.trim(DB.getValue(node, "text", ""))
  if text == "" then
    text = NpcNarratorProtocol.trim(DB.getValue(node, "notes", ""))
  end
  if text == "" then
    text = NpcNarratorProtocol.trim(DB.getValue(node, "description", ""))
  end
  if text == "" then
    text = fallback
  end
  return text
end

local function harvestNamedRecords(kind)
  local rows = {}
  if not DB.getChildren then
    return rows
  end
  for _, node in pairs(DB.getChildren(kind) or {}) do
    local name = recordName(node)
    if name ~= "" then
      table.insert(rows, { id = name, name = name, text = recordText(node, name) })
    end
  end
  return rows
end

function harvestWorld()
  local journals, actors, scenes, items = {}, {}, {}, {}
  if DB.getChildren then
    for _, node in pairs(DB.getChildren("encounter") or {}) do
      local name = recordName(node)
      if name ~= "" then
        table.insert(journals, {
          id = name,
          name = name,
          pages = { { id = "page1", title = name, text = recordText(node, name) } },
        })
      end
    end
    for _, node in pairs(DB.getChildren("npc") or {}) do
      local name = recordName(node)
      if name ~= "" then
        table.insert(actors, { id = name, name = name, type = "npc", biography = recordText(node, name), on_scene = false })
      end
    end
    for _, node in pairs(DB.getChildren("image") or {}) do
      local name = recordName(node)
      if name ~= "" then
        table.insert(scenes, { id = name, name = name, notes = recordText(node, name) })
      end
    end
    for _, node in pairs(DB.getChildren("item") or {}) do
      local name = recordName(node)
      if name ~= "" then
        table.insert(items, {
          id = name,
          name = name,
          type = "item",
          description = recordText(node, name),
        })
      end
    end
  end
  local quests = harvestNamedRecords("quest")
  local notes = harvestNamedRecords("notes")
  if #notes == 0 then
    notes = harvestNamedRecords("note")
  end
  local campaignId = NpcNarratorProtocol.trim(DB.getValue(CAMPAIGN_PATH, ""))
  local bundle = NpcNarratorProtocol.harvestBundle(worldId(), worldId(), journals, actors, scenes, campaignId, items, quests, notes)
  local encoded = Utility.encodeJSON and Utility.encodeJSON(bundle) or ""
  local path = "npcnarrator-vtt-bundle.json"
  if File and File.saveTextFile then
    File.saveTextFile(path, encoded)
    chat("Wrote " .. path .. ". Upload it on the NPC Narrator import page.")
  else
    chat("Harvest ready. Save this JSON and upload it on /import.html.")
    chat(encoded)
  end
end
