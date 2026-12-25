import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LuaFactory } from "wasmoon";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export async function loadProtocol() {
  const factory = new LuaFactory();
  const lua = await factory.createEngine();
  const source = fs.readFileSync(path.join(repoRoot, "extension", "scripts", "protocol.lua"), "utf8");
  await lua.doString(source);
  return lua;
}

export async function loadNpcNarrator() {
  const lua = await loadProtocol();
  await lua.doString(`
    local function decodeJSON(text)
      local source = tostring(text or "")
      local index = 1
      local function peek()
        return source:sub(index, index)
      end
      local function skip()
        while peek():match("%s") do
          index = index + 1
        end
      end
      local parseValue
      local function parseString()
        index = index + 1
        local out = {}
        while index <= #source do
          local char = peek()
          if char == '"' then
            index = index + 1
            return table.concat(out)
          end
          if char == "\\\\" then
            index = index + 1
            local escaped = peek()
            local map = { n = "\\n", r = "\\r", t = "\\t", ['"'] = '"', ["\\\\"] = "\\\\" }
            table.insert(out, map[escaped] or escaped)
            index = index + 1
          else
            table.insert(out, char)
            index = index + 1
          end
        end
        return table.concat(out)
      end
      local function parseNumber()
        local start = index
        if peek() == "-" then
          index = index + 1
        end
        while peek():match("%d") do
          index = index + 1
        end
        return tonumber(source:sub(start, index - 1))
      end
      local function parseArray()
        index = index + 1
        local out = {}
        skip()
        if peek() == "]" then
          index = index + 1
          return out
        end
        while true do
          table.insert(out, parseValue())
          skip()
          if peek() == "]" then
            index = index + 1
            return out
          end
          index = index + 1
          skip()
        end
      end
      local function parseObject()
        index = index + 1
        local out = {}
        skip()
        if peek() == "}" then
          index = index + 1
          return out
        end
        while true do
          skip()
          local key = parseString()
          skip()
          index = index + 1
          out[key] = parseValue()
          skip()
          if peek() == "}" then
            index = index + 1
            return out
          end
          index = index + 1
          skip()
        end
      end
      parseValue = function()
        skip()
        local char = peek()
        if char == '"' then
          return parseString()
        end
        if char == "{" then
          return parseObject()
        end
        if char == "[" then
          return parseArray()
        end
        if source:sub(index, index + 3) == "true" then
          index = index + 4
          return true
        end
        if source:sub(index, index + 4) == "false" then
          index = index + 5
          return false
        end
        if source:sub(index, index + 3) == "null" then
          index = index + 4
          return nil
        end
        return parseNumber()
      end
      local ok, value = pcall(parseValue)
      if ok then
        return value
      end
      return nil
    end

    openedUrls = {}
    chatLines = {}
    db = {
      ["npcnarrator.base"] = "http://127.0.0.1:9",
      ["npcnarrator.session"] = "sess-token",
      ["npcnarrator.campaign"] = "fg_dev",
      ["npcnarrator.after"] = 0,
    }
    Session = { IsHost = false, IsLocal = true }
    User = {
      getUsername = function() return "gm" end,
      getCurrentIdentity = function() return "gm" end,
    }
    DB = {
      getValue = function(path, defaultValue)
        if db[path] == nil then
          return defaultValue
        end
        return db[path]
      end,
      setValue = function(path, _, value)
        db[path] = value
      end,
    }
    Utility = {
      decodeJSON = decodeJSON,
      encodeJSON = function()
        return "{}"
      end,
    }
    ChatManager = {
      SystemMessage = function(text)
        table.insert(chatLines, tostring(text))
      end,
    }
    Comm = {
      registerSlashHandler = function() end,
      addChatMessage = function(message)
        table.insert(chatLines, tostring(message.text or message))
      end,
      deliverChatMessage = function(message)
        table.insert(chatLines, tostring(message.text or ""))
      end,
    }
    Timer = { setTimer = function() end }
    Interface = {
      openURL = function(url, callback)
        table.insert(openedUrls, url)
        local body = "{}"
        if string.find(url, "/npcs", 1, true) then
          body = '{"npcs":[{"id":"innkeeper","name":"Innkeeper"}]}'
        elseif string.find(url, "/locations", 1, true) then
          body = '{"locations":[]}'
        elseif string.find(url, "/party/characters", 1, true) then
          body = '{"characters":[{"id":"gm","name":"GM"}]}'
        elseif string.find(url, "/scene", 1, true) or string.find(url, "scene-access", 1, true) or string.find(url, "/access", 1, true) then
          body = '{"allowed":true}'
        elseif string.find(url, "npc-turn", 1, true) then
          body = '{"narration_text":"The room goes quiet.","dialogue_text":"Welcome in.","npc_name":"Innkeeper"}'
        elseif string.find(url, "/events", 1, true) then
          body = '{"events":[{"seq":1,"type":"campaignText","payload":{"source":"fantasygrounds_npc_turn","narration_text":null,"dialogue_text":null,"npc_text":null}},{"seq":2,"type":"campaignText","payload":{"source":"browser","npc_name":"Innkeeper","narration_text":"A door opens.","dialogue_text":"Come in."}}]}'
        end
        callback(body)
      end,
    }
  `);
  const source = fs.readFileSync(path.join(repoRoot, "extension", "scripts", "npcnarrator.lua"), "utf8");
  await lua.doString(source);
  return lua;
}

export function repoRootPath() {
  return repoRoot;
}
