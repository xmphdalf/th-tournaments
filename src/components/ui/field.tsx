import { cn } from "@/lib/cn";

/**
 * Form controls from the mocks (Admin and Scorer forms).
 *
 * <Field label="Starts"><TextInput name="starts" defaultValue="Mon 7 Dec" /></Field>
 * <Field label="Where"><Select name="where">...</Select></Field>
 * <Choice selected>…</Choice>   a radio card: grey border, blue-tinted when selected
 */
export function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex flex-col gap-2 text-[13.5px] font-semibold text-ink", className)}>
      {label}
      {children}
    </label>
  );
}

const CONTROL =
  "h-12 min-w-0 rounded-[10px] border border-border-strong bg-white text-[15px] font-medium text-ink placeholder:text-placeholder";

export function TextInput({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(CONTROL, "px-3.5", className)} {...props} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(CONTROL, "px-2.5", className)} {...props} />;
}

export function Choice({
  selected = false,
  className,
  type = "button",
  ...props
}: { selected?: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type={type}
      role="radio"
      aria-checked={selected}
      className={cn(
        "rounded-[14px] border text-left text-ink",
        selected ? "border-2 border-brand bg-select-bg" : "border-border-strong bg-white",
        className,
      )}
      {...props}
    />
  );
}
