/**
 * The engine's console output, kept for the whole app session so the
 * Consola tab shows everything even if it was opened late.
 *
 * Starts with the last session's log file (useful after a crash) and follows
 * new lines while the game runs. Read-only: the engine only reads commands
 * from stdin as a dedicated server, so in-game commands still go through the
 * game's own console (~).
 */
import { useSyncExternalStore } from "react";
import { platform } from "./platform";

/** Older lines are dropped past this, to keep the view fast. */
export const MAX_LINES = 5000;

export interface ConsoleLine {
  id: number;
  text: string;
}

export interface ConsoleState {
  lines: ConsoleLine[];
  /** The log file, once there is one. */
  path: string | null;
  /** The lines come from a previous session (before this launch). */
  previous: boolean;
}

let state: ConsoleState = { lines: [], path: null, previous: false };
let nextId = 0;
const listeners = new Set<() => void>();
let started = false;

function set(next: ConsoleState) {
  state = next;
  listeners.forEach((l) => l());
}

function append(lines: string[], extra?: Partial<ConsoleState>) {
  const added = lines.map((text) => ({ id: nextId++, text }));
  const all = state.lines.concat(added);
  set({ ...state, ...extra, lines: all.length > MAX_LINES ? all.slice(-MAX_LINES) : all });
}

export const gameConsole = {
  /** Loads the last log and starts following the game. Call once at startup. */
  async start() {
    if (started) return;
    started = true;
    // Listen first so no line is lost between the snapshot and the events.
    await platform.onGameLog((lines) => append(lines));
    const snapshot = await platform.gameLog();
    if (state.lines.length === 0 && snapshot.lines.length > 0) {
      append(snapshot.lines, { path: snapshot.path, previous: true });
    } else if (snapshot.path) {
      set({ ...state, path: snapshot.path });
    }
  },

  /** A new game is starting: its output replaces the previous session's. */
  newSession(path?: string | null) {
    set({ lines: [], path: path ?? state.path, previous: false });
  },

  /** Puts back what `newSession` cleared (the launch failed). */
  restore(previous: ConsoleState) {
    if (state.lines.length === 0) set(previous);
  },

  setPath(path: string) {
    if (path && path !== state.path) set({ ...state, path });
  },

  clear() {
    set({ ...state, lines: [] });
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  get: () => state,
};

export function useGameConsole(): ConsoleState {
  return useSyncExternalStore(gameConsole.subscribe, gameConsole.get);
}

// ---------------------------------------------------------------------------
// ANSI colours (the engine prints `ESC[1;33mWarning:` and similar)
// ---------------------------------------------------------------------------

export type AnsiColor = "black" | "red" | "green" | "yellow" | "blue" | "magenta" | "cyan" | "white";
const COLORS: AnsiColor[] = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];

export interface Segment {
  text: string;
  color: AnsiColor | null;
  bold: boolean;
}

// eslint-disable-next-line no-control-regex
const SGR = /\x1b\[([\d;]*)m/g;
// Any other escape sequence (cursor moves, line clears): dropped.
// eslint-disable-next-line no-control-regex
const OTHER_ESCAPES = /\x1b\[[\d;?]*[A-Za-ln-z]|\x1b[^[]/g;

/** Splits a line into coloured segments; unknown escape codes are removed. */
export function parseAnsi(line: string): Segment[] {
  const clean = line.replace(OTHER_ESCAPES, "");
  const segments: Segment[] = [];
  let color: AnsiColor | null = null;
  let bold = false;
  let last = 0;
  const push = (text: string) => {
    if (text) segments.push({ text, color, bold });
  };
  for (const match of clean.matchAll(SGR)) {
    push(clean.slice(last, match.index));
    last = match.index + match[0].length;
    const codes = match[1] === "" ? [0] : match[1].split(";").map(Number);
    for (const code of codes) {
      if (code === 0) {
        color = null;
        bold = false;
      } else if (code === 1) bold = true;
      else if (code === 22) bold = false;
      else if (code === 39) color = null;
      else if (code >= 30 && code <= 37) color = COLORS[code - 30];
      else if (code >= 90 && code <= 97) color = COLORS[code - 90];
    }
  }
  push(clean.slice(last));
  return segments;
}

/** The line without escape codes (for search and copying). */
export function plainText(line: string): string {
  return line.replace(OTHER_ESCAPES, "").replace(SGR, "");
}

/** Warning/error level, from the engine's own prefixes. */
export function lineLevel(line: string): "error" | "warning" | null {
  const text = plainText(line);
  if (/\b(error|fatal|segmentation fault)\b/i.test(text)) return "error";
  if (/\bwarning\b/i.test(text)) return "warning";
  return null;
}
