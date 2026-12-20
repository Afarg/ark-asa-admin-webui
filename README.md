# ARK:ASA Admin Web UI

A small, local-only web admin panel for a **personal ARK: Survival Ascended dedicated server** on Windows.
It is built for one administrator running a server for a few friends. It is not a hosting product and is not distributed as a service.

> Unofficial. Not affiliated with or endorsed by Studio Wildcard, Snail Games, Valve, or Overwolf / CurseForge.
> This repository contains no game assets, logos, or mod files.

日本語: 個人で運営する ARK: Survival Ascended 専用サーバー（Windows）を、ブラウザから管理するための小さなローカル専用ツールです。

## What it does

- Server status, start, stop, restart (with scheduled stop/restart) and server update via SteamCMD
- Edit `GameUserSettings.ini` / `Game.ini` with Japanese labels, ranges and explanations (changes made while the server runs are held until the next restart, because the server rewrites its INI on exit)
- Launch options, map switch (free maps only), backups and restore
- Player list, kick, chat, ban list, admin list, join allow-list via RCON
- MOD list management; optional MOD search through the CurseForge API

## Safety design

- Listens on `127.0.0.1` only (port 8091). Own password, set on first visit. Login lockout, same-origin checks, strict CSP.
- Writes to the game config only with an automatic backup, and never while the server is running.
- RCON commands are chosen from an allow-list. No free-form commands.
- The CurseForge key is read from `webui/.env` on the server side only. It is never sent to the browser or written to logs.
  Per the [CurseForge 3rd Party API terms](https://support.curseforge.com/support/solutions/articles/9000207405-curse-forge-3rd-party-api-terms-and-conditions),
  API data (mod names, search results) is not stored or cached.
- Mod files are never downloaded or redistributed by this tool. The game server downloads mods itself from the `-mods=` launch option.

## Requirements

- Windows 10/11, Node.js 22 or later (no npm packages needed)
- An ARK: Survival Ascended dedicated server installed with SteamCMD (App ID 2430930)

## Folder layout

This repository mirrors the layout it expects, so copy it over the root of your server folder:

```
<root>\
  server\            ASA dedicated server files (SteamCMD, not in this repo)
  steamcmd\          SteamCMD (not in this repo)
  backups\           created automatically
  scripts\           backup / RCON / safe stop helpers (this repo)
  start_server.bat   stop_server.bat   update_server.bat   (this repo)
  webui\             the admin panel (this repo)
```

## Run

1. Install the server into `<root>\server` and SteamCMD into `<root>\steamcmd` (see `docs/01_setup_guide.md`).
2. Run `scripts\init_config.ps1` once (creates random join/admin passwords), then `start_server.bat` to check that the server starts.
3. Run `webui\start_webui.bat` and open http://127.0.0.1:8091. Set the panel password on first visit.
4. Optional: copy `webui\.env.example` to `webui\.env` and add a CurseForge API key to enable MOD search.

## Docs

- `docs/01_setup_guide.md` Setup and operation (Japanese)
- `docs/02_design.md` Server layout and script interfaces (Japanese)
- `docs/04_admin_webui_design.md` Admin panel design (Japanese)

## License

MIT. See `LICENSE`.
