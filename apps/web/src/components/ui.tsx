import { type ComponentProps, type ReactNode, useId } from "react";

export const BUTTON_VARIANTS = {
  primary: "h-12 rounded-lg bg-ink px-6 font-medium text-bg",
  compact: "h-11 rounded-lg bg-ink px-4 font-medium text-bg",
  outline: "h-11 rounded-lg border border-edge px-4",
  plain: "h-11",
};

type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof BUTTON_VARIANTS;
};

export function Button({
  variant = "primary",
  type = "button",
  className = "",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`disabled:cursor-default disabled:opacity-60 ${BUTTON_VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

type TextFieldProps = ComponentProps<"input"> & {
  label: string;
  hideLabel?: boolean;
  hint?: string;
};

export function TextField({
  label,
  hideLabel,
  hint,
  className = "",
  ...props
}: TextFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;

  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1 block"}>
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? hintId : undefined}
        className="h-12 w-full rounded-lg border border-edge bg-bg px-4 text-ink placeholder:text-mute"
        {...props}
      />
      {hint && (
        <p id={hintId} className="mt-1 text-mute">
          {hint}
        </p>
      )}
    </div>
  );
}

type StatusLineProps = { children?: ReactNode; tone?: "mute" | "danger" };

export function StatusLine({ children, tone = "mute" }: StatusLineProps) {
  return (
    <output
      className={`mt-2 block min-h-6 ${tone === "danger" ? "text-danger" : "text-mute"}`}
    >
      {children}
    </output>
  );
}

type LoadErrorProps = { error: Error; onRetry: () => void };

export function LoadError({ error, onRetry }: LoadErrorProps) {
  return (
    <div role="alert" className="mt-4">
      <p className="text-danger">{error.message}</p>
      <Button variant="outline" onClick={onRetry} className="mt-3">
        Try again
      </Button>
    </div>
  );
}
