import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

interface SheetProps {
  title: string;
  placement: "center" | "right";
  compact?: boolean;
  onClose: () => void;
  children: ReactNode;
}

const WIDTH: Record<SheetProps["placement"], string> = { center: "max-w-[860px]", right: "max-w-[620px]" };

const PLACEMENT: Record<SheetProps["placement"], string> = {
  center: "m-auto max-h-dvh w-full sm:w-[calc(100%-32px)]",
  right: "my-0 mr-0 ml-auto h-dvh max-h-dvh w-full",
};

export function Sheet({ title, placement, compact, onClose, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      className={`overflow-y-auto border border-rule bg-rail text-ink ${PLACEMENT[placement]} ${compact ? "max-w-[400px]" : WIDTH[placement]}`}
    >
      <header className="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-rule bg-rail pr-2 pl-4">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        <button type="button" aria-label="Close" className="grid size-9 place-items-center text-muted hover:text-ink" onClick={onClose}>
          <X className="size-4" />
        </button>
      </header>
      {children}
    </dialog>
  );
}
