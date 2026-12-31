import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, ListBox, Select } from "@heroui/react";
import type { Key } from "@heroui/react";
import {
  ArrowRightToSquare,
  FloppyDisk,
  GraduationCap,
  Persons,
  Play,
  PlugConnection,
  Plus,
  Shuffle,
  StarFill,
} from "@gravity-ui/icons";
import { chapterFor, SKILLS } from "../lib/games";
import { platform } from "../lib/platform";
import { pingLevel } from "../lib/servers";
import type { LaunchAction, SaveInfo, ServerInfo, Skill } from "../lib/types";

/** The player's servers (favourites and recent ones) and the one picked to join. */
export interface ServerChoice {
  address: string;
  options: string[];
  favorites: string[];
  /** The first live query has come back: a server without info did not answer. */
  loaded: boolean;
  info: (address: string) => ServerInfo | undefined;
  label: (address: string) => string;
  onPick: (address: string) => void;
}

/**
 * A titled, sunken list that takes the free space of the home. It flexes from
 * a zero basis (in pixels: the page has no fixed height for a percentage), so
 * the list shrinks and scrolls before the page does.
 */
function HomeList({
  title,
  label,
  selected,
  rows,
  action,
  children,
}: {
  title: string;
  label: string;
  /** The picked row and the rows there are: the picked one is kept in view as they change. */
  selected?: string;
  rows: string[];
  action?: ReactNode;
  children: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector("[data-selected]")?.scrollIntoView({ block: "nearest" });
  }, [selected, rows.join("|")]);

  return (
    <div className="flex flex-col gap-2 [flex:1_1_0px]">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">{title}</p>
        {action}
      </div>
      <div
        ref={list}
        className="panel server-list home-list overflow-y-auto rounded-xl bg-surface p-1 [flex:1_1_0px]"
        role="listbox"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}

function ServerSelect({ server }: { server: ServerChoice }) {
  return (
    <Select
      aria-label="Servidor"
      className="w-full"
      value={server.address as Key}
      onChange={(key) => key && server.onPick(String(key))}
    >
      <Select.Trigger>
        <Select.Value className="truncate text-xs">{({ selectedText }) => selectedText}</Select.Value>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {server.options.map((s) => (
            <ListBox.Item key={s} id={s} textValue={server.label(s)}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-xs">{server.label(s)}</span>
                {server.info(s) && <span className="font-mono text-[11px] opacity-70">{s}</span>}
              </span>
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

function OpenGameButton({ running, onLaunch }: { running: boolean; onLaunch: (action: LaunchAction) => void }) {
  return (
    <Button
      variant="tertiary"
      className="flex-1"
      data-sfx="launch"
      isDisabled={running}
      onPress={() => onLaunch({ kind: "menu" })}
    >
      <ArrowRightToSquare />
      Abrir juego
    </Button>
  );
}

/** Secondary action: join the picked server. */
function JoinServer({
  server,
  title,
  icon,
  picker = false,
  running,
  onLaunch,
}: {
  server: ServerChoice;
  title: string;
  icon: ReactNode;
  /** Show a dropdown to pick another server (where there is no list for it). */
  picker?: boolean;
  running: boolean;
  onLaunch: (action: LaunchAction) => void;
}) {
  const info = server.info(server.address);
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        size="lg"
        fullWidth
        data-sfx="connect"
        isDisabled={running}
        onPress={() => onLaunch({ kind: "connect", address: server.address })}
      >
        {icon}
        <span className="flex min-w-0 flex-col items-start leading-tight">
          <span>{title}</span>
          <span className="max-w-[300px] truncate text-xs font-normal opacity-80">
            {server.label(server.address)}
            {info && ` · ${info.players}/${info.maxPlayers}`}
          </span>
        </span>
      </Button>
      {picker && server.options.length > 1 && <ServerSelect server={server} />}
    </div>
  );
}

/** "Tus servidores": favourites and recent servers with live info. Click picks, double click joins. */
function ServerRows({
  server,
  running,
  onLaunch,
}: {
  server: ServerChoice;
  running: boolean;
  onLaunch: (action: LaunchAction) => void;
}) {
  return (
    <>
      {server.options.map((address) => {
        const info = server.info(address);
        const offline = server.loaded && !info;
        return (
          <button
            key={address}
            type="button"
            role="option"
            aria-selected={address === server.address}
            data-selected={address === server.address || undefined}
            data-offline={offline || undefined}
            data-sfx="select"
            className="server-row"
            onClick={() => server.onPick(address)}
            onDoubleClick={() => !running && onLaunch({ kind: "connect", address })}
          >
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span className="flex w-full min-w-0 items-center gap-1">
                {server.favorites.includes(address) && (
                  <StarFill className="size-3 shrink-0 opacity-70" aria-label="Favorito" />
                )}
                <span className="truncate text-sm">{server.label(address)}</span>
              </span>
              <span className="truncate text-xs text-muted">
                {info ? info.map : offline ? "Sin respuesta" : "Consultando…"}
              </span>
            </span>
            {info && (
              <span className="flex shrink-0 flex-col items-end">
                <span className="text-sm tabular-nums">
                  {info.players}/{info.maxPlayers}
                </span>
                <span className="text-xs tabular-nums" data-ping={pingLevel(info.pingMs)}>
                  {info.pingMs} ms
                </span>
              </span>
            )}
          </button>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Counter-Strike
// ---------------------------------------------------------------------------

interface CounterStrikeProps {
  running: boolean;
  server: ServerChoice | null;
  /** YaPB is installed. */
  bots: boolean;
  botCount: number;
  map: string | undefined;
  canShuffle: boolean;
  onShuffle: () => void;
  /** Opens the server browser. */
  onBrowse: () => void;
  onLaunch: (action: LaunchAction) => void;
}

export function CounterStrikeActions({
  running,
  server,
  bots,
  botCount,
  map,
  canShuffle,
  onShuffle,
  onBrowse,
  onLaunch,
}: CounterStrikeProps) {
  return (
    <div className="flex flex-col gap-3 [flex:1_1_0px]">
      <HomeList
        title="Tus servidores"
        label="Tus servidores"
        selected={server?.address}
        rows={server?.options ?? []}
        action={
          <button type="button" className="home-link text-xs" onClick={onBrowse}>
            Ver todos
          </button>
        }
      >
        {server ? (
          <ServerRows server={server} running={running} onLaunch={onLaunch} />
        ) : (
          <p className="p-4 text-center text-xs text-muted">
            Todavía no jugaste en ningún servidor. Los que uses y tus favoritos van a aparecer acá.
          </p>
        )}
      </HomeList>

      <Button size="lg" fullWidth data-sfx="launch" isDisabled={running} onPress={() => onLaunch({ kind: "menu" })}>
        <Play />
        <span className="flex flex-col items-start leading-tight">
          <span>Jugar</span>
          <span className="text-xs font-normal opacity-80">Abre el menú del juego</span>
        </span>
      </Button>

      {server && (
        <JoinServer server={server} title="Conectar" icon={<PlugConnection />} running={running} onLaunch={onLaunch} />
      )}

      {bots && map && (
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            data-sfx="bots"
            isDisabled={running}
            onPress={() => onLaunch({ kind: "bots", map, count: botCount })}
          >
            <Persons />
            <span className="flex flex-col items-start leading-tight">
              <span>Práctica con bots</span>
              <span className="text-xs font-normal opacity-70">
                {map} · {botCount} bots
              </span>
            </span>
          </Button>
          <Button
            isIconOnly
            size="lg"
            variant="secondary"
            aria-label="Otro mapa al azar"
            data-sfx="shuffle"
            isDisabled={running || !canShuffle}
            onPress={onShuffle}
          >
            <Shuffle />
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Half-Life
// ---------------------------------------------------------------------------

const saveDateFmt = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "154:02" (minutes:seconds, as the game stores it) → "2 h 34 min". */
export function formatElapsed(elapsed: string | null): string | null {
  const minutes = Number(elapsed?.split(":")[0]);
  if (!elapsed || !Number.isFinite(minutes)) return null;
  if (minutes < 1) return "menos de 1 min";
  const h = Math.floor(minutes / 60);
  return h > 0 ? `${h} h ${minutes % 60} min` : `${minutes} min`;
}

/** What a save is, for the player: its chapter, or whatever name it has. */
export function saveTitle(save: SaveInfo): string {
  return chapterFor(save.map) ?? save.title ?? save.map ?? save.name;
}

function saveKind(name: string): string {
  if (name === "quick") return "Guardado rápido";
  if (name.startsWith("quick")) return "Guardado rápido anterior";
  if (name === "autosave") return "Autoguardado";
  if (name.startsWith("autosave")) return "Autoguardado anterior";
  return name;
}

function saveDetail(save: SaveInfo): string {
  return [saveDateFmt.format(new Date(save.modified * 1000)), formatElapsed(save.elapsed) && `${formatElapsed(save.elapsed)} de juego`]
    .filter(Boolean)
    .join(" · ");
}

/** The screenshot the game took when saving, or a placeholder. */
function SaveShot({ gameDir, save }: { gameDir: string; save: SaveInfo }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!save.hasShot) return;
    let cancelled = false;
    let created: string | null = null;
    platform.saveShot(gameDir, save.name).then((bytes) => {
      if (cancelled || !bytes) return;
      created = URL.createObjectURL(new Blob([bytes], { type: "image/bmp" }));
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [gameDir, save.name, save.modified, save.hasShot]);

  if (!url) {
    return (
      <span className="save-shot save-shot--empty" aria-hidden>
        <FloppyDisk />
      </span>
    );
  }
  return <img src={url} className="save-shot" alt="" draggable={false} onError={() => setUrl(null)} />;
}

interface HalfLifeProps {
  gameDir: string;
  running: boolean;
  saves: SaveInfo[];
  /** The campaign maps are installed. */
  campaign: boolean;
  skill: Skill;
  onSkill: (skill: Skill) => void;
  server: ServerChoice | null;
  onLaunch: (action: LaunchAction, map?: string | null) => void;
}

export function HalfLifeActions({ gameDir, running, saves, campaign, skill, onSkill, server, onLaunch }: HalfLifeProps) {
  const [picked, setPicked] = useState<string | null>(null);
  // The newest save unless another one was picked (and still exists).
  const save = saves.find((s) => s.name === picked) ?? saves[0];

  return (
    <div className="flex flex-col gap-3 [flex:1_1_0px]">
      <HomeList
        title="Partidas guardadas"
        label="Partidas guardadas"
        selected={save?.name}
        rows={saves.map((s) => s.name)}
      >
        {saves.map((s) => (
          <button
            key={s.name}
            type="button"
            role="option"
            aria-selected={s.name === save?.name}
            data-selected={s.name === save?.name || undefined}
            data-sfx="select"
            className="server-row"
            onClick={() => setPicked(s.name)}
            onDoubleClick={() => !running && onLaunch({ kind: "load", save: s.name }, s.map)}
          >
            <SaveShot gameDir={gameDir} save={s} />
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span className="w-full truncate text-sm">{saveTitle(s)}</span>
              <span className="w-full truncate text-xs text-muted">
                {saveKind(s.name)} · {saveDetail(s)}
              </span>
            </span>
          </button>
        ))}
        {saves.length === 0 && (
          <p className="p-4 text-center text-xs text-muted">
            Todavía no hay partidas guardadas. Cuando guardes en el juego, van a aparecer acá.
          </p>
        )}
      </HomeList>

      {!campaign && (
        <p className="text-xs text-warning">
          No se encontraron los mapas de la campaña (valve/maps). Con Half-Life instalado en Steam aparecen
          solos; mientras tanto podés jugar en servidores.
        </p>
      )}

      {save && (
        <Button
          size="lg"
          fullWidth
          data-sfx="continue"
          isDisabled={running}
          onPress={() => onLaunch({ kind: "load", save: save.name }, save.map)}
        >
          <Play />
          <span className="flex min-w-0 flex-col items-start leading-tight">
            <span>Continuar</span>
            <span className="max-w-[300px] truncate text-xs font-normal opacity-80">
              {saveTitle(save)} · {saveKind(save.name)}
            </span>
          </span>
        </Button>
      )}

      <div className="flex gap-2">
        <Button
          variant={save ? "secondary" : "primary"}
          size="lg"
          className="flex-1"
          data-sfx="newgame"
          isDisabled={running || !campaign}
          onPress={() => onLaunch({ kind: "newGame", skill })}
        >
          <Plus />
          <span className="flex flex-col items-start leading-tight">
            <span>Nueva partida</span>
            <span className="text-xs font-normal opacity-70">Campaña desde el principio</span>
          </span>
        </Button>
        <Select
          aria-label="Dificultad"
          className="skill-select w-28 shrink-0"
          value={skill as Key}
          onChange={(key) => {
            const match = SKILLS.find((s) => String(s.id) === String(key));
            if (match) onSkill(match.id);
          }}
        >
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {SKILLS.map((s) => (
                <ListBox.Item key={s.id} id={s.id} textValue={s.label}>
                  {s.label}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
      </div>

      {server && (
        <JoinServer
          server={server}
          title="Multijugador"
          icon={<Persons />}
          picker
          running={running}
          onLaunch={(action) => onLaunch(action)}
        />
      )}

      <div className="flex gap-2">
        <Button
          variant="tertiary"
          className="flex-1"
          data-sfx="training"
          isDisabled={running || !campaign}
          onPress={() => onLaunch({ kind: "training" })}
        >
          <GraduationCap />
          Entrenamiento
        </Button>
        <OpenGameButton running={running} onLaunch={onLaunch} />
      </div>
    </div>
  );
}
