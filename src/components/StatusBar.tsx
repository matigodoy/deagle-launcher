import { Button, Spinner } from "@heroui/react";
import { Gear } from "@gravity-ui/icons";

interface Props {
  /** What the launcher is doing, e.g. "Listo" or "Jugando Half-Life…". */
  text: string;
  busy: boolean;
  /** Right-hand cell: engine version. */
  detail?: string | null;
  updateCount: number;
  onOpenSettings: () => void;
}

/** Bottom bar, like the status bar of the old Valve tools: state on the left, settings on the right. */
export function StatusBar({ text, busy, detail, updateCount, onOpenSettings }: Props) {
  return (
    <footer className="status-bar">
      <p className="status-bar__cell status-bar__cell--main" role="status" aria-live="polite">
        {busy && <Spinner size="sm" color="current" className="status-bar__spinner" />}
        <span className="truncate">{text}</span>
      </p>
      {detail && (
        <p className="status-bar__cell" title="Versión del motor Xash3D FWGS">
          {detail}
        </p>
      )}
      <span className="relative shrink-0">
        <Button
          size="sm"
          variant="secondary"
          className="status-bar__button"
          aria-label={updateCount ? `Ajustes (${updateCount} actualizaciones)` : "Ajustes"}
          data-sfx="open"
          onPress={onOpenSettings}
        >
          <Gear />
          Ajustes
        </Button>
        {updateCount > 0 && <span className="update-dot" aria-hidden="true" />}
      </span>
    </footer>
  );
}
