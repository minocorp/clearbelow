import { cloneElement, type ReactElement, useId } from "react";

type Control = ReactElement<{ id?: string; className?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>;

interface FieldProps {
  label: string;
  problem?: string;
  className?: string;
  children: Control;
}

export function Field({ label, problem, className, children }: FieldProps) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[12px] text-muted">{label}</label>
      {cloneElement(children, {
        id,
        className: `field ${children.props.className ?? ""}`,
        "aria-invalid": Boolean(problem),
        "aria-describedby": problem ? `${id}-problem` : undefined,
      })}
      {problem && <p id={`${id}-problem`} className="mt-1 text-[11.5px] text-[#ff8080]">{problem}</p>}
    </div>
  );
}
