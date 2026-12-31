/**
 * The games the launcher can start. Each one is a folder the engine loads
 * with `-game` (see `Game` in src-tauri/src/game.rs) and keeps its own
 * config, server history and favourites.
 */
import type { GameDirStatus, GameId } from "./types";

export interface GameDef {
  id: GameId;
  name: string;
  /** Two letters shown when the game's own icon can't be read from the install. */
  monogram: string;
  /** What Discord shows while playing. */
  presence: string;
  /** Public server list the Xash3D FWGS engine itself uses for its server browser. */
  serverListUrl: string;
  /** YaPB practice matches. */
  bots: boolean;
  /** cs16-client's crosshair editor. */
  crosshair: boolean;
  /** Single-player campaign with saved games. */
  campaign: boolean;
  /** The community server list in servers/argentina.json. */
  argentinaList: boolean;
}

const xashList = (folder: string) => `https://xash.su/server-list/v1/servers/${folder}`;

export const GAMES: readonly GameDef[] = [
  {
    id: "cstrike",
    name: "Counter-Strike 1.6",
    monogram: "CS",
    presence: "Counter-Strike 1.6",
    serverListUrl: xashList("cstrike"),
    bots: true,
    crosshair: true,
    campaign: false,
    argentinaList: true,
  },
  {
    id: "valve",
    name: "Half-Life",
    monogram: "HL",
    presence: "Half-Life",
    serverListUrl: xashList("valve"),
    bots: false,
    crosshair: false,
    campaign: true,
    argentinaList: false,
  },
];

export function gameDef(id: GameId): GameDef {
  return GAMES.find((g) => g.id === id) ?? GAMES[0];
}

export function isReady(status: GameDirStatus, id: GameId): boolean {
  return id === "valve" ? status.hlReady : status.csReady;
}

/** What the install is missing to run this game, in the order to fix it. */
export function missingFor(status: GameDirStatus, id: GameId): string[] {
  const missing: string[] = [];
  if (!status.engine) missing.push("El motor Xash3D");
  else if (!status.executable || status.quarantined) missing.push("Permiso para ejecutar el motor");
  if (!status.valve) missing.push("Los archivos de Half-Life (valve/) de tu copia de Steam");
  if (id === "cstrike") {
    if (!status.cstrike) missing.push("Los archivos de Counter-Strike (cstrike/) de tu copia de Steam");
    if (!status.client) missing.push("cs16-client (viene con la instalación automática)");
  } else if (!status.hlLibs) {
    missing.push("Las librerías de Half-Life del motor (vienen con la instalación automática)");
  }
  return missing;
}

/** Half-Life's chapters by the map a game was saved on (`c1a0` → "Anomalous Materials"). */
const CHAPTERS: [RegExp, string][] = [
  [/^t0a0/, "Hazard Course"],
  [/^c0a0/, "Black Mesa Inbound"],
  [/^c1a0/, "Anomalous Materials"],
  [/^c1a1/, "Unforeseen Consequences"],
  [/^c1a2/, "Office Complex"],
  [/^c1a3/, "We've Got Hostiles"],
  [/^c1a4/, "Blast Pit"],
  [/^c2a1/, "Power Up"],
  [/^c2a2/, "On A Rail"],
  [/^c2a3/, "Apprehension"],
  [/^c2a4[d-g]/, "Questionable Ethics"],
  [/^c2a4/, "Residue Processing"],
  [/^c2a5/, "Surface Tension"],
  [/^c3a1/, "Forget About Freeman!"],
  [/^c3a2/, "Lambda Core"],
  [/^c4a1[a-f]/, "Interloper"],
  [/^c4a1/, "Xen"],
  [/^c4a2/, "Gonarch's Lair"],
  [/^c4a3/, "Nihilanth"],
  [/^c5a1/, "Endgame"],
];

export function chapterFor(map: string | null | undefined): string | null {
  if (!map) return null;
  const lower = map.toLowerCase();
  return CHAPTERS.find(([pattern]) => pattern.test(lower))?.[1] ?? null;
}

export const SKILLS: { id: 1 | 2 | 3; label: string }[] = [
  { id: 1, label: "Fácil" },
  { id: 2, label: "Medio" },
  { id: 3, label: "Difícil" },
];
