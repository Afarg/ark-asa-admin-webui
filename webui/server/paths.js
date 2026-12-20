'use strict';

const path = require('path');

const WEBUI = path.join(__dirname, '..');
const ROOT = path.join(WEBUI, '..'); // D:\game_server\ark\ascended
const SAVED = path.join(ROOT, 'server', 'ShooterGame', 'Saved');
const BACKUPS = path.join(ROOT, 'backups');

module.exports = {
  ROOT,
  SAVED,
  BACKUPS,
  PUBLIC: path.join(WEBUI, 'public'),
  CONFIG: path.join(WEBUI, 'config'),
  DATA: path.join(WEBUI, 'data'),
  LOG_DIR: path.join(BACKUPS, 'webui_log'),
  INI_BACKUP: path.join(BACKUPS, 'webui_ini'),
  START_BAT: path.join(ROOT, 'start_server.bat'),
  STOP_PS1: path.join(ROOT, 'scripts', 'stop_server.ps1'),
  RCON_PS1: path.join(ROOT, 'scripts', 'rcon.ps1'),
  BACKUP_PS1: path.join(ROOT, 'scripts', 'backup.ps1'),
  STATUS_PS1: path.join(__dirname, 'ark_status.ps1'),
  GUS: path.join(SAVED, 'Config', 'WindowsServer', 'GameUserSettings.ini'),
  GAMEINI: path.join(SAVED, 'Config', 'WindowsServer', 'Game.ini'),
  SERVER_LOG: path.join(SAVED, 'Logs', 'ShooterGame.log'),
  LAUNCH_OVERRIDES: path.join(WEBUI, 'config', 'launch_overrides.cmd'),
  LAUNCH_PROFILE: path.join(WEBUI, 'config', 'launch_profile.json'),
  MODS: path.join(WEBUI, 'config', 'mods.json'),
  MODS_PREVIOUS: path.join(WEBUI, 'config', 'mods_previous.json'),
  BANS: path.join(WEBUI, 'config', 'bans.json'),
  ADMIN_LIST: path.join(SAVED, 'AllowedCheaterAccountIDs.txt'),
  JOIN_LIST: path.join(ROOT, 'server', 'ShooterGame', 'Binaries', 'Win64', 'PlayersExclusiveJoinList.txt'),
  UPDATE_BAT: path.join(ROOT, 'update_server.bat'),
  STEAMCMD: path.join(ROOT, 'steamcmd', 'steamcmd.exe'),
  APPMANIFEST: path.join(ROOT, 'server', 'steamapps', 'appmanifest_2430930.acf'),
};
