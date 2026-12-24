# NPC Narrator — Fantasy Grounds Extension

Fantasy Grounds Unity extension that links a campaign to an [NPC Narrator](https://github.com/discgolferusa/NPC-Yaml-Editor-CSharp) campaign.

Fantasy Grounds can only HTTP GET through `Interface.openURL`. This extension talks to the Yaml Editor `/api/fantasygrounds/*` adapter. It never calls middleware directly.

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
2. Host the Fantasy Grounds campaign.
3. `/npcnarrator base http://127.0.0.1:PORT` when talking to a local editor. The default is `https://www.npcnarrator.com`.
4. `/npcnarrator bind PAIRING_CODE`
5. `/npcnarrator npcs`
6. `/npcnarrator talk NPCID the line you speak`
7. `/npcnarrator knowledge` shows the party-visible board.

Audio stays on the browser or Discord table. Fantasy Grounds v1 posts text replies in chat.

## Tests

```powershell
npm test
```

Layer 1 uses a stub editor. Layer 2 starts the sibling Yaml Editor. The live install check copies the extension into this machine’s Fantasy Grounds data folder.

See `docs/INTEGRATION_TESTING.md`.
