import type { MonitorInfo } from "../lib/types";

interface Props {
  monitors: MonitorInfo[];
  selected: number;
  supported: boolean;
  onSelect: (index: number) => void;
}

const BOX_HEIGHT = 36;

/** A small drawing of the monitors in their real macOS arrangement; click one to pick it. */
export function MonitorPicker({ monitors, selected, supported, onSelect }: Props) {
  if (monitors.length === 0) return null;

  const minX = Math.min(...monitors.map((m) => m.x));
  const minY = Math.min(...monitors.map((m) => m.y));
  const maxX = Math.max(...monitors.map((m) => m.x + m.width));
  const maxY = Math.max(...monitors.map((m) => m.y + m.height));
  const totalW = maxX - minX;
  const totalH = maxY - minY;
  const aspect = totalW / totalH;
  const current = monitors[selected];

  return (
    <div className="flex flex-col gap-1">
      <div className="form-row">
        <p className="label text-sm font-medium">Monitor</p>
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="panel shrink-0 rounded-lg bg-surface p-1.5">
            <div className="relative" style={{ height: BOX_HEIGHT, width: Math.min(BOX_HEIGHT * aspect, 150) }}>
              {monitors.map((m) => {
                const isSelected = m.index === selected;
                return (
                  <button
                    key={m.index}
                    type="button"
                    onClick={() => onSelect(m.index)}
                    aria-pressed={isSelected}
                    data-selected={isSelected || undefined}
                    data-sfx="select"
                    aria-label={`${m.name}, ${m.width} por ${m.height}`}
                    className={[
                      "monitor-tile absolute flex items-center justify-center rounded border-2 text-xs font-semibold transition-colors",
                      "outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      isSelected
                        ? "border-accent bg-accent/15 text-foreground"
                        : "border-border bg-default text-muted hover:border-muted hover:text-foreground",
                    ].join(" ")}
                    style={{
                      left: `${((m.x - minX) / totalW) * 100}%`,
                      top: `${((m.y - minY) / totalH) * 100}%`,
                      width: `calc(${(m.width / totalW) * 100}% - 2px)`,
                      height: `calc(${(m.height / totalH) * 100}% - 2px)`,
                    }}
                  >
                    {m.index + 1}
                  </button>
                );
              })}
            </div>
          </div>
          {current && (
            <p className="flex min-w-0 flex-col text-xs leading-tight">
              <span className="truncate">{current.name}</span>
              <span className="text-muted">
                {current.width}×{current.height}
              </span>
            </p>
          )}
        </div>
      </div>

      {!supported && (
        <p className="text-[11px] leading-snug text-warning">
          Este motor todavía abre en la pantalla principal (tu elección queda guardada). Para moverlo, usá
          Mission Control y arrastrá la ventana.
        </p>
      )}
    </div>
  );
}
