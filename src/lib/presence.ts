/** Builds the Discord Rich Presence text for the current game session. */
import { chapterFor, gameDef, SKILLS } from "./games";
import { platform } from "./platform";
import { cleanName } from "./servers";
import type { GameId, LaunchAction, Presence } from "./types";

export interface Session {
  game: GameId;
  action: LaunchAction;
  /** Map of the saved game being continued, when known. */
  map?: string | null;
  /** Unix milliseconds when the game was launched. */
  startedAt: number;
}

export async function presenceFor(session: Session): Promise<Presence> {
  const { action, startedAt } = session;
  const title = gameDef(session.game).presence;
  switch (action.kind) {
    case "connect": {
      const [status] = await platform.queryServers([action.address]).catch(() => []);
      const info = status?.info;
      if (!info) return { details: `${title} · Online`, startedAt };
      return {
        details: `${title} · ${info.map} · ${info.players}/${info.maxPlayers}`,
        state: cleanName(info.name) || undefined,
        startedAt,
      };
    }
    case "bots":
      return {
        details: `${title} · ${action.map}`,
        state: `Práctica con ${action.count} bots`,
        startedAt,
      };
    case "newGame": {
      const skill = SKILLS.find((s) => s.id === action.skill)?.label.toLowerCase();
      return { details: `${title} · Campaña`, state: skill ? `Nueva partida en ${skill}` : "Nueva partida", startedAt };
    }
    case "training":
      return { details: `${title} · Hazard Course`, state: "Curso de entrenamiento", startedAt };
    case "load":
      return { details: `${title} · Campaña`, state: chapterFor(session.map) ?? undefined, startedAt };
    case "menu":
      return { details: title, state: "En el menú principal", startedAt };
  }
}
