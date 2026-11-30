export type WindowMode = "windowed" | "fullscreen" | "borderless";

/** "classic" = 2004-era Steam/HLDS look; "modern" = default HeroUI dark. */
export type Skin = "classic" | "modern";

export interface SteamStatus {
  steamInstalled: boolean;
  csInstalled: boolean;
  /** Steam's Half-Life folder (has valve/ and cstrike/), when Counter-Strike is installed. */
  dataDir: string | null;
}

export interface InstallManifest {
  engineCommit: string;
  enginePublishedAt: string;
  clientPublishedAt: string;
  /** Unix seconds. */
  installedAt: number;
}

/** Engine + cs16-client installed and managed by the launcher. */
export interface OfficialInstall {
  gameDir: string;
  manifest: InstallManifest;
}

export interface InstallProgress {
  step: "engine" | "client" | "extract" | "done";
  label: string;
  downloaded: number;
  total: number;
}

export interface GameDirStatus {
  engine: boolean;
  executable: boolean;
  quarantined: boolean;
  valve: boolean;
  cstrike: boolean;
  client: boolean;
  bots: boolean;
  supportsDisplay: boolean;
  ok: boolean;
}

export type LaunchAction =
  | { kind: "menu" }
  | { kind: "connect"; address: string }
  | { kind: "bots"; map: string; count: number };

export interface LaunchOptions {
  gameDir: string;
  windowMode: WindowMode;
  width?: number;
  height?: number;
  display?: number;
  action: LaunchAction;
  extraArgs?: string;
  playerName?: string;
  /** Read-only game data folder (Steam's), passed to the engine as -rodir. */
  dataDir?: string;
  /** Written as the engine's hud_scale before launching. */
  hudScale?: number;
}

export interface ServerInfo {
  name: string;
  map: string;
  folder: string;
  game: string;
  players: number;
  maxPlayers: number;
  bots: number;
  password: boolean;
  vac: boolean;
  pingMs: number;
}

export interface ServerStatus {
  address: string;
  info: ServerInfo | null;
  error: string | null;
}

export interface PlayerInfo {
  name: string;
  score: number;
  durationSecs: number;
}

export interface EngineVersion {
  build: number;
  commit: string;
  branch: string;
  platform: string;
}

export interface InstalledVersions {
  engine: EngineVersion | null;
  /** Unix seconds. */
  clientBuiltAt: number | null;
}

/** What Discord shows while playing. */
export interface Presence {
  details: string;
  state?: string;
  /** Unix milliseconds. */
  startedAt?: number;
}

export interface GameExited {
  code: number | null;
  success: boolean;
  log: string[];
  logPath: string;
}

export interface GameLogSnapshot {
  lines: string[];
  /** The log file, or null before the first game. */
  path: string | null;
}

export interface MonitorInfo {
  /** SDL display index the engine would use for this monitor. */
  index: number;
  name: string;
  /** Logical (point) geometry, as macOS lays the displays out. */
  x: number;
  y: number;
  width: number;
  height: number;
  primary: boolean;
  /** Backing scale factor: 2 on Retina screens. */
  scaleFactor: number;
}

/** "native" = the monitor's own resolution. */
export type Resolution = "native" | `${number}x${number}`;

export interface Settings {
  skin: Skin;
  gameDir: string | null;
  /** Read the game data from Steam's folder instead of the install's own valve/ and cstrike/. */
  dataDir: string | null;
  windowMode: WindowMode;
  resolution: Resolution;
  display: number;
  botCount: number;
  extraArgs: string;
  minimizeOnLaunch: boolean;
  /** UI sound effects, read from the user's game install. */
  sounds: boolean;
  /** 0–100. */
  volume: number;
  /** Last server the launcher connected to (overrides the in-game history). */
  lastServer: string | null;
  /** Server addresses starred in the server browser. */
  favorites: string[];
  /** "auto" = the screen's scale factor (2 on Retina), or a fixed HUD scale. */
  hudScale: "auto" | number;
  /** Show the current game on the user's Discord profile. */
  discordPresence: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  skin: "classic",
  gameDir: null,
  dataDir: null,
  windowMode: "borderless",
  resolution: "native",
  display: 0,
  botCount: 9,
  extraArgs: "",
  minimizeOnLaunch: true,
  sounds: true,
  volume: 60,
  lastServer: null,
  favorites: [],
  hudScale: "auto",
  discordPresence: true,
};
