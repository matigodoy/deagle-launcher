/**
 * UI sound effects using classic Half-Life / Counter-Strike sounds read from
 * the user's own game folder (see `sound_file` in src-tauri/src/game.rs).
 *
 * Any element can pick its sound with `data-sfx="<name>"`, or opt out with
 * `data-sfx="none"`. Other buttons, options and checkboxes get "click".
 */
import { platform } from "./platform";
import type { GameId } from "./types";
import { decodeWav } from "./wav";

export type SoundName =
  | "click"
  | "open"
  | "close"
  | "select"
  | "deny"
  | "connect"
  | "bots"
  | "launch"
  | "shuffle"
  | "newgame"
  | "continue"
  | "training";

/** Preloaded for every game; the rest load on first use (not every game has them all). */
const COMMON_SOUNDS: SoundName[] = ["click", "open", "close", "select", "deny", "connect", "launch"];

/** Quiet files (the HL menu sounds) get boosted, loud ones tamed, so all sit at a similar level. */
const TARGET_PEAK = 0.7;
const MAX_BOOST = 4;

interface Loaded {
  buffer: AudioBuffer;
  gain: number;
}

/** How long a stuck `resume()` may take before the context is replaced. */
const RESUME_TIMEOUT_MS = 400;

let ctx: AudioContext | null = null;
let gameDir: string | null = null;
let dataDir: string | null = null;
let game: GameId = "cstrike";
let enabled = true;
let volume = 0.6;
let cache = new Map<SoundName, Promise<Loaded | null>>();

function context(): AudioContext {
  ctx ??= new AudioContext();
  return ctx;
}

/**
 * Drops the audio context so the next sound gets a fresh one. Decoded
 * buffers are not tied to a context, so the cache stays valid.
 */
function resetContext() {
  const old = ctx;
  ctx = null;
  old?.close().catch(() => {});
}

/**
 * A context that is actually playing. WebKit can leave it "suspended" or
 * "interrupted" (window minimized while playing, Mac asleep, audio output
 * changed), and `resume()` sometimes never settles; in that case the context
 * is replaced instead of leaving every later sound silent.
 */
async function runningContext(): Promise<AudioContext> {
  const audio = context();
  if (audio.state === "running") return audio;
  const resumed = await Promise.race([
    audio.resume().then(() => true, () => false),
    new Promise<boolean>((r) => setTimeout(() => r(false), RESUME_TIMEOUT_MS)),
  ]);
  if (resumed && (audio.state as string) === "running") return audio;
  resetContext();
  const fresh = context();
  if (fresh.state !== "running") await fresh.resume().catch(() => {});
  return fresh;
}

async function load(name: SoundName): Promise<Loaded | null> {
  if (!gameDir) return null;
  const bytes = await platform.gameSound(gameDir, dataDir, game, name);
  if (!bytes) return null;
  const wav = decodeWav(bytes);
  if (!wav) return null;

  const audio = context();
  const buffer = audio.createBuffer(wav.channels.length, wav.channels[0].length, wav.sampleRate);
  let peak = 0;
  wav.channels.forEach((data, i) => {
    buffer.copyToChannel(data, i);
    for (const v of data) peak = Math.max(peak, Math.abs(v));
  });
  const gain = peak > 0 ? Math.min(MAX_BOOST, TARGET_PEAK / peak) : 1;
  return { buffer, gain };
}

function get(name: SoundName) {
  let entry = cache.get(name);
  if (!entry) {
    const loading = load(name).catch(() => null);
    entry = loading;
    cache.set(name, loading);
    // A failed load (e.g. the folder was being updated) is retried next time
    // instead of muting that sound until the launcher restarts.
    loading.then((loaded) => {
      if (!loaded && cache.get(name) === loading) cache.delete(name);
    });
  }
  return entry;
}

export const sfx = {
  configure(options: {
    gameDir: string | null;
    dataDir: string | null;
    /** The selected game: its action sounds are the ones that play. */
    game: GameId;
    enabled: boolean;
    volume: number;
  }) {
    if (options.gameDir !== gameDir || options.dataDir !== dataDir || options.game !== game) {
      gameDir = options.gameDir;
      dataDir = options.dataDir;
      game = options.game;
      cache = new Map();
      if (gameDir) COMMON_SOUNDS.forEach(get); // preload: first click should not lag
    }
    enabled = options.enabled;
    volume = Math.max(0, Math.min(1, options.volume / 100));
  },

  async play(name: SoundName) {
    if (!enabled || volume === 0 || !gameDir) return;
    // Start waking the context while still inside the click (user gesture).
    const ready = runningContext();
    const [loaded, audio] = await Promise.all([get(name), ready]);
    if (!loaded) return;

    const source = audio.createBufferSource();
    source.buffer = loaded.buffer;
    const gain = audio.createGain();
    gain.gain.value = loaded.gain * volume;
    source.connect(gain).connect(audio.destination);
    source.start();
  },

  /** Call when the audio situation may have changed (e.g. the game closed). */
  refresh() {
    if (ctx && ctx.state !== "running") resetContext();
  },
};

// A switch can report both its label and its hidden input; the dedupe below
// keeps that to one sound per toggle.
const CLICKABLE = 'button, [role="option"], [role="switch"], [role="checkbox"], .switch__content';
const DEDUPE_MS = 100;

/** One document-level listener gives every control its click sound. */
export function installClickSounds(): () => void {
  let last: { key: Element; at: number } | null = null;
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const el = target?.closest?.(CLICKABLE);
    if (!el || el.closest('[aria-disabled="true"], :disabled')) return;
    // Closing the drawer plays "close" from its onOpenChange instead.
    if (el.matches(".drawer__close-trigger")) return;
    const key = el.closest(".switch") ?? el;
    if (last && last.key === key && event.timeStamp - last.at < DEDUPE_MS) return;
    last = { key, at: event.timeStamp };
    const named = el.closest("[data-sfx]")?.getAttribute("data-sfx");
    if (named === "none") return;
    sfx.play((named as SoundName | null) ?? "click");
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}

// A new audio output (headphones, a monitor's speakers) can leave the old
// context playing into nothing: start over with a fresh one.
try {
  navigator.mediaDevices?.addEventListener?.("devicechange", () => resetContext());
} catch {
  /* not available in this webview */
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") sfx.refresh();
});
