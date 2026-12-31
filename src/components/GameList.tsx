import { useEffect, useState } from "react";
import { GAMES, isReady, type GameDef } from "../lib/games";
import { platform } from "../lib/platform";
import type { GameDirStatus, GameId } from "../lib/types";

interface Props {
  gameDir: string;
  dataDir: string | null;
  status: GameDirStatus;
  selected: GameId;
  /** The game that is open right now, if any. */
  running: GameId | null;
  onSelect: (game: GameId) => void;
  /** Double click on a game that can be played: open it on its menu. */
  onOpen: (game: GameId) => void;
}

/**
 * The game's own icon, read from the user's copy of the game (like the UI
 * sounds, it is never shipped with the launcher). Without one, its initials.
 */
function GameIcon({ game, gameDir, dataDir }: { game: GameDef; gameDir: string; dataDir: string | null }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    setUrl(null);
    platform.gameIcon(gameDir, dataDir, game.id).then((bytes) => {
      if (cancelled || !bytes) return;
      created = URL.createObjectURL(new Blob([bytes], { type: "image/x-icon" }));
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [game.id, gameDir, dataDir]);

  return url ? (
    <img src={url} className="game-row__icon" alt="" draggable={false} onError={() => setUrl(null)} />
  ) : (
    <span className="game-row__icon game-row__icon--text" aria-hidden="true">
      {game.monogram}
    </span>
  );
}

/** "My games", the way the 2004 Steam window listed them: pick one to play. */
export function GameList({ gameDir, dataDir, status, selected, running, onSelect, onOpen }: Props) {
  return (
    <section className="game-list" aria-label="Juegos">
      <div className="game-list__head" aria-hidden="true">
        <span>Mis juegos</span>
        <span>Estado</span>
      </div>
      <div className="panel game-list__rows" role="listbox" aria-label="Juego">
        {GAMES.map((game) => {
          const ready = isReady(status, game.id);
          const isSelected = game.id === selected;
          const state = running === game.id ? "En ejecución" : ready ? "Listo para jugar" : "No disponible";
          return (
            <button
              key={game.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              data-selected={isSelected || undefined}
              data-unavailable={!ready || undefined}
              data-running={running === game.id || undefined}
              data-sfx="select"
              className="game-row"
              onClick={() => onSelect(game.id)}
              onDoubleClick={() => ready && !running && onOpen(game.id)}
            >
              <GameIcon game={game} gameDir={gameDir} dataDir={dataDir} />
              <span className="game-row__name">{game.name}</span>
              <span className="game-row__state">{state}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
