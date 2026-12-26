import { type Preset, PRESETS } from "./CameraRig";

interface ViewToolbarProps {
  preset: Preset | null;
  onPreset: (preset: Preset) => void;
  onReset: () => void;
  showGistBuffer: boolean;
  onShowGistBuffer: (show: boolean) => void;
}

const ITEM = "h-full px-2.5 max-lg:px-3";

export function ViewToolbar({ preset, onPreset, onReset, showGistBuffer, onShowGistBuffer }: ViewToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Plant view"
      onDoubleClick={(e) => e.stopPropagation()}
      className="absolute bottom-3 left-3 z-10 flex h-8 items-center divide-x divide-rule overflow-hidden rounded-[3px] border border-[#333c4b] bg-rail text-[11.5px] pointer-coarse:h-10"
    >
      {(Object.keys(PRESETS) as Preset[]).map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={preset === id}
          onClick={() => onPreset(id)}
          className={`${ITEM} ${preset === id ? "bg-[#263041] font-medium text-ink" : "text-muted hover:bg-row hover:text-ink"}`}
        >
          {id}
        </button>
      ))}
      <button type="button" onClick={onReset} title="Reset camera to isometric view" className={`${ITEM} text-muted hover:bg-row hover:text-ink`}>Reset</button>
      <button
        type="button"
        role="switch"
        aria-checked={showGistBuffer}
        title="Show the 8-cell downwind box[] discretization enforced by PostgreSQL 17 EXCLUDE USING gist"
        onClick={() => onShowGistBuffer(!showGistBuffer)}
        className={`flex items-center gap-2 whitespace-nowrap ${ITEM} hover:bg-row ${showGistBuffer ? "text-ink" : "text-muted"}`}
      >
        <span className={`flex h-3 w-5 rounded-[2px] border p-px ${showGistBuffer ? "justify-end border-ink" : "border-[#465063]"}`}>
          <span className={`w-2 rounded-[1px] ${showGistBuffer ? "bg-ink" : "bg-muted"}`} />
        </span>
        PG17 8-cell buffer
      </button>
    </div>
  );
}
