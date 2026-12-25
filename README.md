# NPC Narrator — Fantasy Grounds Extension

Fantasy Grounds Unity extension that links a campaign to an [NPC Narrator](https://github.com/discgolferusa/NPC-Yaml-Editor-CSharp) campaign.

Fantasy Grounds can only HTTP GET through `Interface.openURL`. This extension talks to the Yaml Editor `/api/fantasygrounds/*` adapter. It never calls middleware directly.

The host keeps the session token. Players send OOB requests to the host; the host performs HTTP and delivers chat, including whispers.

## Install

### Unpacked folder (development)

```powershell
npm install
npm run install:local
```

That copies `extension/` to:

```text
%APPDATA%\SmiteWorks\Fantasy Grounds\extensions\npc-narrator
```

### Packaged `.ext`

```powershell
npm run package
```

Copy `dist/npc-narrator.ext` into the Fantasy Grounds `extensions` folder.

Enable **NPC Narrator** on the campaign Extensions list.

## GM setup

1. In NPC Narrator GM Console → **Prepare** → **Fantasy Grounds** → generate a pairing code.
2. Host the Fantasy Grounds campaign. Local mode also counts as host.
3. `/npcnarrator base http://127.0.0.1:PORT` when talking to a local editor. The default is `https://www.npcnarrator.com`.
4. `/npcnarrator bind PAIRING_CODE`
5. Players: `/npcnarrator talk NPC your line` or `/npcnarrator whisper NPC your line`
6. `/npcnarrator knowledge` shows the party-visible board, threads, and clocks.
7. Host: `/npcnarrator maps`, `/npcnarrator character PLAYERID`, `/npcnarrator create npc`, `/npcnarrator create location`, `/npcnarrator harvest`, `/npcnarrator unbind`

The host polls `/api/fantasygrounds/events` for captions and recaps. Recaps become story records under `encounter`. Audio stays on the browser or Discord table.

Harvest writes `npcnarrator-vtt-bundle.json` for upload on the editor import page.

## Tests

```powershell
npm test
```

Layer 1 uses a stub editor. Layer 2 starts the sibling Yaml Editor. The live install check copies the extension into this machine’s Fantasy Grounds data folder.

See `docs/INTEGRATION_TESTING.md`.
