export type WindowMode = "windowed" | "fullscreen" | "borderless";

/** "classic" = 2004-era Steam/HLDS look; "modern" = default HeroUI dark. */
export type Skin = "classic" | "modern";

/** A game the launcher can start: the folder the engine loads with `-game`. */
export type GameId = "cstrike" | "valve";

export interface SteamStatus {
  steamInstalled: boolean;
  csInstalled: boolean;
  hlInstalled: boolean;
  /** Steam's Half-Life folder (valve/ and, with Counter-Strike, cstrike/), when either game is installed. */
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
  /** The engine's Half-Life libraries for this Mac are installed. */
  hlLibs: boolean;
  /** Half-Life's single-player maps are present. */
  campaign: boolean;
  supportsDisplay: boolean;
  /** Counter-Strike can be launched. */
  csReady: boolean;
  /** Half-Life can be launched. */
  hlReady: boolean;
  /** At least one game can be launched. */
  ok: boolean;
}

export type LaunchAction =
  | { kind: "menu" }
  | { kind: "connect"; address: string }
  | { kind: "bots"; map: string; count: number }
  /** Half-Life's campaign from the start. skill: 1 easy, 2 medium, 3 hard. */
  | { kind: "newGame"; skill: Skill }
  /** Half-Life's Hazard Course. */
  | { kind: "training" }
  /** Continue a Half-Life saved game. */
  | { kind: "load"; save: string };

export type Skill = 1 | 2 | 3;

/** A Half-Life saved game in the install. */
export interface SaveInfo {
  /** File name without `.sav`. */
  name: string;
  map: string | null;
  title: string | null;
  /** Play time when it was saved, `mm:ss`. */
  elapsed: string | null;
  /** Unix seconds. */
  modified: number;
  /** The engine stored a screenshot with it. */
  hasShot: boolean;
}

export interface LaunchOptions {
  game: GameId;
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

/** What the launcher remembers for each game. */
export interface GameSettings {
  /** Last server the launcher connected to (overrides the in-game history). */
  lastServer: string | null;
  /** Server addresses starred in the server browser. */
  favorites: string[];
}

export interface Settings {
  skin: Skin;
  /** The game selected in the game list. */
  game: GameId;
  games: Record<GameId, GameSettings>;
  /** Difficulty for a new Half-Life campaign. */
  skill: Skill;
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
  /** "auto" = the screen's scale factor (2 on Retina), or a fixed HUD scale. */
  hudScale: "auto" | number;
  /** Show the current game on the user's Discord profile. */
  discordPresence: boolean;
}

const emptyGameSettings = (): GameSettings => ({ lastServer: null, favorites: [] });

export const DEFAULT_SETTINGS: Settings = {
  skin: "classic",
  game: "cstrike",
  games: { cstrike: emptyGameSettings(), valve: emptyGameSettings() },
  skill: 2,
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
  hudScale: "auto",
  discordPresence: true,
};

/**
 * Settings as saved by any version of the launcher → current settings.
 * Before Half-Life support, `lastServer` and `favorites` were top-level and
 * meant Counter-Strike's.
 */
export function migrateSettings(saved: unknown): Settings {
  const raw = (saved && typeof saved === "object" ? saved : {}) as Partial<Settings> & {
    lastServer?: string | null;
    favorites?: string[];
  };
  const { lastServer, favorites, games, ...rest } = raw;
  const forGame = (id: GameId, legacy?: Partial<GameSettings>): GameSettings => {
    const own = games?.[id];
    return {
      lastServer: own?.lastServer ?? legacy?.lastServer ?? null,
      favorites: [...(own?.favorites ?? legacy?.favorites ?? [])],
    };
  };
  return {
    ...DEFAULT_SETTINGS,
    ...rest,
    game: rest.game === "valve" ? "valve" : "cstrike",
    skill: rest.skill === 1 || rest.skill === 3 ? rest.skill : 2,
    games: { cstrike: forGame("cstrike", { lastServer, favorites }), valve: forGame("valve") },
  };
}
