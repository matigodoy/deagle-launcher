import { useEffect, useState } from "react";
import { Alert, Button, Input, Label, Tabs, TextField } from "@heroui/react";
import { Copy, FolderOpen, Terminal } from "@gravity-ui/icons";
import { ConsoleView } from "./ConsoleView";
import { CrosshairEditor } from "./CrosshairEditor";
import { Credits } from "./Credits";
import { GameList } from "./GameList";
import { MonitorPicker } from "./MonitorPicker";
import { CounterStrikeActions, HalfLifeActions, type ServerChoice } from "./PlayActions";
import { ServerBrowser } from "./ServerBrowser";
import { SettingsDrawer } from "./SettingsDrawer";
import { StatusBar } from "./StatusBar";
import { gameDef, isReady, missingFor } from "../lib/games";
import { platform } from "../lib/platform";
import { cleanName } from "../lib/servers";
import { checkUpdates, type UpdateReport } from "../lib/updates";
import { presenceFor, type Session } from "../lib/presence";
import { sfx } from "../lib/sfx";
import { gameConsole, plainText } from "../lib/console";
import type {
  GameDirStatus,
  GameExited,
  GameId,
  GameSettings,
  LaunchAction,
  LaunchOptions,
  MonitorInfo,
  InstallManifest,
  InstallProgress,
  OfficialInstall,
  SaveInfo,
  ServerInfo,
  Settings,
  SteamStatus,
} from "../lib/types";

interface Props {
  settings: Settings;
  status: GameDirStatus;
  steam: SteamStatus | null;
  official: OfficialInstall | null;
  previous: InstallManifest | null;
  installing: boolean;
  progress: InstallProgress | null;
  /** Resolve to an error message, or null on success. */
  onUpdateOfficial: () => Promise<string | null>;
  onRollbackOfficial: () => Promise<string | null>;
  onChange: (patch: Partial<Settings>) => void;
  onChangeGameDir: () => void;
}

type Section = "play" | "servers" | "crosshair" | "console";

const SERVER_INFO_REFRESH_MS = 30_000;
/** Servers listed (and queried) on the home; the browser has the rest. */
const MAX_HOME_SERVERS = 12;

function pickRandom<T>(list: T[], avoid?: T): T | undefined {
  const pool = list.length > 1 ? list.filter((x) => x !== avoid) : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

function resolutionFor(settings: Settings, monitor: MonitorInfo | undefined) {
  if (settings.resolution !== "native") {
    const [width, height] = settings.resolution.split("x").map(Number);
    return { width, height };
  }
  // Exclusive fullscreen needs a concrete mode; borderless and windowed
  // use the desktop size / the size the engine remembers.
  if (settings.windowMode === "fullscreen" && monitor) {
    return { width: monitor.width, height: monitor.height };
  }
  return {};
}

/** Retina screens render the game at physical pixels, so the HUD needs 2x. */
function hudScaleFor(settings: Settings, monitor: MonitorInfo | undefined): number | undefined {
  if (settings.hudScale !== "auto") return settings.hudScale;
  return monitor ? Math.max(1, Math.round(monitor.scaleFactor * 2) / 2) : undefined;
}

export function MainScreen({
  settings,
  status,
  steam,
  official,
  previous,
  installing,
  progress,
  onUpdateOfficial,
  onRollbackOfficial,
  onChange,
  onChangeGameDir,
}: Props) {
  const gameDir = settings.gameDir!;
  const game = settings.game;
  const def = gameDef(game);
  const ready = isReady(status, game);
  const perGame = settings.games[game];
  const [section, setSection] = useState<Section>("play");
  const [name, setName] = useState("");
  const [servers, setServers] = useState<string[]>([]);
  const [saves, setSaves] = useState<SaveInfo[]>([]);
  const [serverInfo, setServerInfo] = useState<Record<string, ServerInfo>>({});
  const [serverInfoLoaded, setServerInfoLoaded] = useState(false);
  const [maps, setMaps] = useState<string[]>([]);
  const [map, setMap] = useState<string>();
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [running, setRunning] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crash, setCrash] = useState<GameExited | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [discordAvailable, setDiscordAvailable] = useState(false);
  const [updates, setUpdates] = useState<UpdateReport | null>(null);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  async function runUpdateCheck() {
    setCheckingUpdates(true);
    try {
      setUpdates(await checkUpdates(gameDir, official));
    } finally {
      setCheckingUpdates(false);
    }
  }

  // One check per launch is plenty (GitHub allows 60 anonymous requests per hour).
  useEffect(() => {
    runUpdateCheck();
  }, [gameDir, official?.manifest.engineCommit, official?.manifest.clientPublishedAt]);

  const managed = !!official && official.gameDir === gameDir;
  const engineOrClientUpdate = !!updates && (updates.engine.available || updates.client.available);
  const [versionError, setVersionError] = useState<string | null>(null);

  async function updateGame() {
    setVersionError(null);
    const err = await onUpdateOfficial();
    if (err) {
      setVersionError(err);
      sfx.play("deny");
    }
  }

  async function rollbackGame() {
    setVersionError(null);
    const err = await onRollbackOfficial();
    if (err) {
      setVersionError(err);
      sfx.play("deny");
    }
  }

  useEffect(() => {
    platform.discordAvailable().then(setDiscordAvailable).catch(() => {});
  }, []);

  // Discord Rich Presence while playing; refreshed so server players/map stay current.
  useEffect(() => {
    if (!discordAvailable) return;
    if (!running || !session || !settings.discordPresence) {
      platform.discordPresence(null).catch(() => {});
      return;
    }
    let cancelled = false;
    const update = async () => {
      const presence = await presenceFor(session);
      if (!cancelled) platform.discordPresence(presence).catch(() => {});
    };
    update();
    const timer = setInterval(update, SERVER_INFO_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [discordAvailable, running, session, settings.discordPresence]);

  const updateCount = updates
    ? [updates.launcher, updates.engine, updates.client].filter((u) => u.available).length
    : 0;

  /** Stores what the launcher remembers for the selected game (last server, favourites). */
  const changeGame = (patch: Partial<GameSettings>) =>
    onChange({ games: { ...settings.games, [game]: { ...perGame, ...patch } } });

  useEffect(() => {
    platform.listMaps(gameDir).then((list) => {
      setMaps(list);
      setMap(list.includes("de_dust2") ? "de_dust2" : pickRandom(list));
    });
    platform.monitors().then(setMonitors);
    platform.isGameRunning().then(setRunning);
  }, [gameDir]);

  // Each game has its own name, server history and saved games.
  useEffect(() => {
    let cancelled = false;
    setName("");
    setServers([]);
    setServerInfo({});
    setServerInfoLoaded(false);
    setSaves([]);
    platform.readPlayerName(gameDir, settings.dataDir, game).then((n) => !cancelled && setName(n ?? ""));
    platform.recentServers(gameDir, game).then((list) => !cancelled && setServers(list));
    if (def.campaign) platform.listSaves(gameDir).then((list) => !cancelled && setSaves(list));
    return () => {
      cancelled = true;
    };
  }, [gameDir, game]);

  // A tab the selected game doesn't have (the crosshair editor is Counter-Strike's).
  useEffect(() => {
    if (section === "crosshair" && !def.crosshair) setSection("play");
  }, [game]);

  useEffect(() => {
    const unlisten = platform.onGameExited((e) => {
      setRunning(false);
      gameConsole.setPath(e.logPath);
      sfx.refresh();
      platform.restore();
      setSession(null);
      platform.readPlayerName(gameDir, settings.dataDir, game).then((n) => n && setName(n));
      platform.recentServers(gameDir, game).then(setServers);
      if (def.campaign) platform.listSaves(gameDir).then(setSaves);
      if (!e.success) {
        setCrash(e);
        sfx.play("deny");
      }
    });
    return () => {
      unlisten.then((off) => off());
    };
  }, [gameDir, game]);

  useEffect(() => {
    if (crash || error) document.getElementById("launch-feedback")?.scrollIntoView({ behavior: "smooth" });
  }, [crash, error]);

  // "Tus servidores": favourites first, then the in-game history (newest first).
  const known = [...new Set([...perGame.favorites, ...servers])];
  const serverOptions = (
    perGame.lastServer && !known.includes(perGame.lastServer) ? [perGame.lastServer, ...known] : known
  ).slice(0, MAX_HOME_SERVERS);
  // The last one the launcher used is picked; otherwise the newest in history.
  const server =
    perGame.lastServer && serverOptions.includes(perGame.lastServer)
      ? perGame.lastServer
      : (servers.find((s) => serverOptions.includes(s)) ?? serverOptions[0]);
  const display = Math.min(settings.display, Math.max(monitors.length - 1, 0));

  // Live name / map / players for those servers.
  const optionsKey = serverOptions.join(",");
  useEffect(() => {
    if (!serverOptions.length || section !== "play" || running || !ready) return;
    let cancelled = false;
    const load = () =>
      platform
        .queryServers(serverOptions)
        .then((list) => {
          if (cancelled) return;
          setServerInfo(Object.fromEntries(list.filter((s) => s.info).map((s) => [s.address, s.info!])));
          setServerInfoLoaded(true);
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, SERVER_INFO_REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // serverOptions is represented by optionsKey
  }, [optionsKey, section, running, ready]);

  // Until the engine supports -display it always opens on the main screen.
  const gameMonitor = status.supportsDisplay ? monitors[display] : monitors.find((m) => m.primary);

  /** `target` is the game to open (the selected one by default); `map` the saved game's map, if any. */
  async function launch(action: LaunchAction, target: GameId = game, map?: string | null) {
    setError(null);
    setCrash(null);
    const options: LaunchOptions = {
      game: target,
      gameDir,
      windowMode: settings.windowMode,
      ...resolutionFor(settings, monitors[display]),
      display,
      action,
      extraArgs: settings.extraArgs || undefined,
      // The name field shows the selected game's name; another game keeps its own.
      playerName: target === game ? name.trim() || undefined : undefined,
      dataDir: settings.dataDir ?? undefined,
      hudScale: hudScaleFor(settings, gameMonitor),
    };
    const previousOutput = gameConsole.get();
    gameConsole.newSession();
    try {
      await platform.launchGame(options);
      setRunning(true);
      setSession({ game: target, action, map, startedAt: Date.now() });
      if (action.kind === "connect" && target === game) changeGame({ lastServer: action.address });
      if (settings.minimizeOnLaunch) platform.minimize();
    } catch (e) {
      gameConsole.restore(previousOutput);
      setError(String(e));
      sfx.play("deny");
    }
  }

  const serverLabel = (address: string) => {
    const info = serverInfo[address];
    return info ? cleanName(info.name) || address : address;
  };

  const serverChoice: ServerChoice | null =
    serverOptions.length > 0 && server
      ? {
          address: server,
          options: serverOptions,
          favorites: perGame.favorites,
          loaded: serverInfoLoaded,
          info: (address) => serverInfo[address],
          label: serverLabel,
          onPick: (address) => changeGame({ lastServer: address }),
        }
      : null;

  const runningGame = running ? (session?.game ?? null) : null;
  const installPercent =
    progress && progress.total > 0 ? Math.round((progress.downloaded / progress.total) * 100) : null;
  const statusText = installing
    ? progress && progress.step !== "extract" && installPercent !== null
      ? `${progress.label}: ${installPercent}%`
      : "Instalando…"
    : running
      ? `Jugando${runningGame ? ` ${gameDef(runningGame).name}` : ""}… el launcher vuelve al cerrar el juego.`
      : ready
        ? "Listo"
        : `${def.name} no está disponible`;
  const engineLabel = managed && official ? `Motor ${official.manifest.engineCommit}` : null;
  const missing = ready ? [] : missingFor(status, game);

  return (
    <div className="flex h-full flex-col">
      <GameList
        gameDir={gameDir}
        dataDir={settings.dataDir}
        status={status}
        selected={game}
        running={runningGame}
        onSelect={(id) => id !== game && onChange({ game: id })}
        onOpen={(id) => {
          if (id !== game) onChange({ game: id });
          launch({ kind: "menu" }, id);
        }}
      />

      <Tabs
        className="flex min-h-0 flex-1 flex-col"
        selectedKey={section}
        onSelectionChange={(key) => setSection(key as Section)}
      >
        <Tabs.ListContainer className="px-4">
          <Tabs.List aria-label="Secciones">
            <Tabs.Tab id="play">
              Jugar
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="servers">
              Servidores
              <Tabs.Indicator />
            </Tabs.Tab>
            {def.crosshair && (
              <Tabs.Tab id="crosshair">
                Mira
                <Tabs.Indicator />
              </Tabs.Tab>
            )}
            <Tabs.Tab id="console">
              Consola
              {running && <span className="live-dot" aria-label="(en vivo)" />}
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>

        <Tabs.Panel id="play" className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full flex-col gap-4 px-4 pt-4 pb-4">
            {updates?.launcher.available && (
              <Alert status="accent">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>Deagle Launcher {updates.launcher.latest} disponible</Alert.Title>
                  <Alert.Description>Tenés la {updates.launcher.current}.</Alert.Description>
                </Alert.Content>
                <Button size="sm" variant="secondary" onPress={() => platform.openUrl(updates.launcher.url)}>
                  Ver
                </Button>
              </Alert>
            )}

            {managed && engineOrClientUpdate && !running && (
              <Alert status="accent">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>Hay una versión nueva del juego</Alert.Title>
                  <Alert.Description>
                    {installing && progress
                      ? progress.step === "extract"
                        ? "Instalando…"
                        : `${progress.label}: ${Math.round((progress.downloaded / Math.max(progress.total, 1)) * 100)}%`
                      : [updates?.engine.available && "motor Xash3D", updates?.client.available && "cs16-client"]
                          .filter(Boolean)
                          .join(" y ") + ". Tu configuración se conserva."}
                  </Alert.Description>
                  {versionError && <Alert.Description>{versionError}</Alert.Description>}
                </Alert.Content>
                <Button size="sm" variant="secondary" isPending={installing} onPress={updateGame}>
                  Actualizar
                </Button>
              </Alert>
            )}

            {!ready ? (
              <Alert status="warning">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{def.name} no está disponible en esta instalación</Alert.Title>
                  <Alert.Description>
                    Falta:
                    <ul className="mt-1 list-disc pl-4">
                      {missing.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </Alert.Description>
                  <Button size="sm" variant="secondary" className="mt-2" onPress={onChangeGameDir}>
                    <FolderOpen />
                    Revisar la instalación
                  </Button>
                </Alert.Content>
              </Alert>
            ) : (
              <>
                <TextField className="form-row" value={name} onChange={setName} maxLength={31}>
                  <Label>Tu nombre</Label>
                  <Input placeholder="Player" />
                </TextField>

                {/* Nothing to choose with a single screen. */}
                {monitors.length > 1 && (
                  <MonitorPicker
                    monitors={monitors}
                    selected={display}
                    supported={status.supportsDisplay}
                    onSelect={(index) => onChange({ display: index })}
                  />
                )}

                {game === "valve" ? (
                  <HalfLifeActions
                    gameDir={gameDir}
                    running={running}
                    saves={saves}
                    campaign={status.campaign}
                    skill={settings.skill}
                    onSkill={(skill) => onChange({ skill })}
                    server={serverChoice}
                    onLaunch={(action, map) => launch(action, game, map)}
                  />
                ) : (
                  <CounterStrikeActions
                    running={running}
                    server={serverChoice}
                    bots={status.bots}
                    botCount={settings.botCount}
                    map={map}
                    canShuffle={maps.length > 1}
                    onShuffle={() => setMap(pickRandom(maps, map))}
                    onBrowse={() => setSection("servers")}
                    onLaunch={(action) => launch(action)}
                  />
                )}
              </>
            )}
          </div>
        </Tabs.Panel>

        <Tabs.Panel id="servers" className="min-h-0 flex-1 px-4 pt-4 pb-4">
          <ServerBrowser
            key={game}
            game={def}
            gameDir={gameDir}
            favorites={perGame.favorites}
            onFavoritesChange={(favorites) => changeGame({ favorites })}
            canConnect={ready && !running}
            paused={running}
            onConnect={(address) => launch({ kind: "connect", address })}
          />
        </Tabs.Panel>

        {def.crosshair && (
          <Tabs.Panel id="crosshair" className="min-h-0 flex-1 px-4 pt-4 pb-4">
            <CrosshairEditor gameDir={gameDir} dataDir={settings.dataDir} running={running} />
          </Tabs.Panel>
        )}

        <Tabs.Panel id="console" className="min-h-0 flex-1 px-4 pt-4 pb-4">
          <ConsoleView running={running} />
        </Tabs.Panel>
      </Tabs>

      {(error || crash) && (
        <div className="flex max-h-[45%] flex-col gap-3 overflow-y-auto px-4 pb-3">
          <div id="launch-feedback" />
          {error && (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>No se pudo abrir el juego</Alert.Title>
                <Alert.Description>{error}</Alert.Description>
              </Alert.Content>
            </Alert>
          )}

          {crash && (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content className="min-w-0">
                <Alert.Title>
                  El juego se cerró con un error{crash.code !== null ? ` (código ${crash.code})` : ""}
                </Alert.Title>
                <pre className="log-box mt-2 max-h-32 overflow-auto rounded-md bg-background/60 p-2 font-mono text-[11px] leading-snug whitespace-pre-wrap select-text">
                  {crash.log.slice(-20).map(plainText).join("\n") || "Sin salida en el log."}
                </pre>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => navigator.clipboard.writeText(crash.log.map(plainText).join("\n"))}
                  >
                    <Copy />
                    Copiar log
                  </Button>
                  <Button size="sm" variant="secondary" onPress={() => setSection("console")}>
                    <Terminal />
                    Ver en la consola
                  </Button>
                </div>
              </Alert.Content>
            </Alert>
          )}
        </div>
      )}

      <StatusBar
        text={statusText}
        busy={running || installing}
        detail={engineLabel}
        updateCount={updateCount}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <Credits isOpen={creditsOpen} onOpenChange={setCreditsOpen} />

      <SettingsDrawer
        isOpen={settingsOpen}
        onOpenChange={(open) => {
          if (!open) sfx.play("close");
          setSettingsOpen(open);
        }}
        discordAvailable={discordAvailable}
        steam={steam}
        managed={managed}
        previous={previous}
        installing={installing}
        progress={progress}
        versionError={versionError}
        onUpdateGame={updateGame}
        onRollbackGame={rollbackGame}
        updates={updates}
        checkingUpdates={checkingUpdates}
        onCheckUpdates={runUpdateCheck}
        onShowCredits={() => {
          setSettingsOpen(false);
          setCreditsOpen(true);
        }}
        settings={settings}
        onChange={onChange}
        onChangeGameDir={() => {
          setSettingsOpen(false);
          onChangeGameDir();
        }}
      />
    </div>
  );
}
