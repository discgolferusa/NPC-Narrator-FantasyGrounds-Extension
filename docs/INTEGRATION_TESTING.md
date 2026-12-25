# Fantasy Grounds integration testing

This extension runs against this machine’s Fantasy Grounds Unity install and the sibling Yaml Editor.

## What the harness proves

| Layer | Backend | Confidence |
|---|---|---|
| Unit | Lua protocol helpers in wasmoon | Command parsing, URL building, mapping, harvest, callback shapes |
| 1 | Stub editor HTTP | Bind, catalogs, whisper turn, events poll, unbind |
| 2 | Local Yaml Editor + stub middleware | Pairing, bind, catalogs, scene access, npc-turn, events, unbind |
| Live install | Real FG data folder | Unpacked extension lands where FG loads it |

```powershell
npm test
```

Layer 2 looks for the sibling editor at `../NPC-Yaml-Editor-CSharp`. Override with `NPC_YAML_EDITOR_ROOT`. Set `NPC_REQUIRE_FANTASYGROUNDS_LAYER2=1` to fail instead of skip when the editor or Fantasy Grounds is missing.

Optional path overrides: `NPC_FANTASYGROUNDS_INSTALL` (default `C:\Program Files\SmiteWorks\Fantasy Grounds`) and `NPC_FANTASYGROUNDS_DATA` (default `%APPDATA%\SmiteWorks\Fantasy Grounds`).

## Live-only checks

The automated suite does not host a Fantasy Grounds campaign window. After install, smoke these in a real campaign:

1. Enable **NPC Narrator** and confirm chat shows the load line.
2. `/npcnarrator bind CODE` against a local or demo editor.
3. Player `/npcnarrator talk NPCID hello` and confirm narration plus dialogue appear in chat.
4. Player `/npcnarrator whisper NPCID secret` and confirm only the speaker and host see it.
5. Export a recap from the GM console and confirm a story record appears under encounter.
