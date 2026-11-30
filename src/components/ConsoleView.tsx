import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Switch, TextField } from "@heroui/react";
import { ArrowDown, Check, Copy, FolderOpen, TrashBin } from "@gravity-ui/icons";
import { platform } from "../lib/platform";
import { gameConsole, lineLevel, parseAnsi, plainText, useGameConsole, type ConsoleLine } from "../lib/console";

interface Props {
  running: boolean;
}

/** Pixels from the bottom that still count as "following" the output. */
const STICK_THRESHOLD = 24;

function Line({ line }: { line: ConsoleLine }) {
  const segments = useMemo(() => parseAnsi(line.text), [line.text]);
  const level = lineLevel(line.text);
  return (
    <div className="console-line" data-level={level ?? undefined}>
      {segments.length === 0
        ? " "
        : segments.map((s, i) => (
            <span key={i} data-color={s.color ?? undefined} data-bold={s.bold || undefined}>
              {s.text}
            </span>
          ))}
    </div>
  );
}

/** Live view of the engine's output (read-only: commands go in the game's own console). */
export function ConsoleView({ running }: Props) {
  const { lines, path, previous } = useGameConsole();
  const [query, setQuery] = useState("");
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [stick, setStick] = useState(true);
  const [copied, setCopied] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());

  const visible = useMemo(
    () =>
      lines.filter(
        (l) =>
          (!problemsOnly || lineLevel(l.text) !== null) &&
          (!deferredQuery || plainText(l.text).toLowerCase().includes(deferredQuery)),
      ),
    [lines, problemsOnly, deferredQuery],
  );

  // Follow new output unless the user scrolled up to read something.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick) el.scrollTop = el.scrollHeight;
  }, [visible, stick]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD;
    if (atBottom !== stick) setStick(atBottom);
  }

  async function copy() {
    await navigator.clipboard.writeText(visible.map((l) => plainText(l.text)).join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const status = running
    ? "El juego está abierto: la salida aparece en vivo."
    : previous
      ? "Salida de la última partida."
      : lines.length > 0
        ? "El juego se cerró."
        : "Todavía no hay salida. Abrí el juego para verla acá.";

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TextField aria-label="Buscar en la consola" className="min-w-40 flex-1" value={query} onChange={setQuery}>
          <Input variant="secondary" placeholder="Buscar en la salida…" className="w-full text-xs" />
        </TextField>
        <Switch isSelected={problemsOnly} onChange={setProblemsOnly}>
          <Switch.Content>
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            Solo avisos y errores
          </Switch.Content>
        </Switch>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          onScroll={onScroll}
          className="console-view log-box absolute inset-0 overflow-auto rounded-md p-2 select-text"
          role="log"
          aria-live="off"
          aria-label="Salida del motor"
        >
          {visible.length > 0 ? (
            visible.map((l) => <Line key={l.id} line={l} />)
          ) : (
            <p className="console-empty">
              {lines.length > 0 ? "Ninguna línea coincide con el filtro." : "Sin salida todavía."}
            </p>
          )}
        </div>
        {!stick && visible.length > 0 && (
          <Button
            size="sm"
            variant="secondary"
            className="absolute right-3 bottom-3 shadow-md"
            onPress={() => setStick(true)}
          >
            <ArrowDown />
            Ir al final
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-muted">
          {status}
          {lines.length > 0 && ` · ${visible.length === lines.length ? lines.length : `${visible.length} de ${lines.length}`} líneas`}
        </p>
        <Button size="sm" variant="tertiary" isDisabled={visible.length === 0} onPress={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copiado" : "Copiar"}
        </Button>
        <Button size="sm" variant="tertiary" isDisabled={!path} onPress={() => path && platform.revealPath(path)}>
          <FolderOpen />
          Ver archivo
        </Button>
        <Button size="sm" variant="tertiary" isDisabled={lines.length === 0} onPress={() => gameConsole.clear()}>
          <TrashBin />
          Limpiar
        </Button>
      </div>
      <p className="text-[11px] leading-snug text-muted">
        Solo lectura: para escribir comandos usá la consola del juego (tecla ~).
      </p>
    </div>
  );
}
