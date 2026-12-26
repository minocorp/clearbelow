interface SwitchProps {
  label: string;
  detail: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}

export function SwitchMark({ on }: { on: boolean }) {
  return (
    <span className={`flex h-5 w-9 shrink-0 rounded-[3px] border p-0.5 ${on ? "justify-end border-clear bg-clear/25" : "border-[#465063] bg-canvas"}`}>
      <span className={`w-3.5 rounded-[1px] ${on ? "bg-clear" : "bg-muted"}`} />
    </span>
  );
}

export function Switch({ label, detail, on, disabled, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex w-full items-center justify-between gap-3 border-t border-rule px-4 py-2.5 text-left hover:bg-row disabled:opacity-50"
    >
      <span>
        <span className="block font-medium">{label}</span>
        <span className="num mt-0.5 block text-[11px] text-muted">{detail}</span>
      </span>
      <SwitchMark on={on} />
    </button>
  );
}
