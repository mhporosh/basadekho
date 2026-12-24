import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { useTranslation } from "react-i18next";

import { tone, type ChoiceGroup, CHOICES } from "../lib/choices";
import { useServerStatus } from "../lib/server";
import { Waking } from "./Waking";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
};

export function Button({ variant = "primary", size = "md", loading, className, children, disabled, ...rest }: BtnProps) {
  const styles = {
    // White text on the orange door colour is fine (design §8).
    primary: "bg-door text-white hover:bg-door-dark shadow-sm",
    secondary: "bg-white text-wood border border-sand hover:bg-sand-light",
    ghost: "text-wood hover:bg-sand-light",
    danger: "bg-white text-bad border border-bad/30 hover:bg-bad/5",
  }[variant];
  const sizes = size === "sm" ? "px-3 py-1.5 text-sm" : "px-4 py-2";
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        styles,
        sizes,
        className,
      )}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Spinner small />}
      {children}
    </button>
  );
}

// Full width unless the caller sets its own base width (e.g. "w-auto", "w-24").
const fullWidth = (className?: string) => (/(^|\s)w-/.test(className ?? "") ? "" : "w-full");
const inputBase =
  "rounded-lg border border-sand bg-white px-3 py-2 text-wood placeholder:text-wood-soft/50 focus:border-door focus:outline-none focus:ring-2 focus:ring-door/20";

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(fullWidth(className), inputBase, className)} {...rest} />;
}

/** Password box with an eye button that shows or hides what was typed. */
export function PasswordInput({ className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      {/* Edge draws its own eye; ours replaces it. */}
      <Input type={shown ? "text" : "password"} className={cx("pr-11 [&::-ms-reveal]:hidden", className)} {...rest} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={t(shown ? "auth.hide_password" : "auth.show_password")}
        title={t(shown ? "auth.hide_password" : "auth.show_password")}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-wood-soft hover:text-door"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {shown && <path d="M4 4l16 16" />}
        </svg>
      </button>
    </span>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(fullWidth(className), inputBase, "min-h-24", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx(fullWidth(className), inputBase, "select", className)} {...rest}>
      {children}
    </select>
  );
}

/** <select> filled from a choice group, labels from i18n. */
export function ChoiceSelect({
  group,
  empty,
  only,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { group: ChoiceGroup; empty?: string; only?: readonly string[] }) {
  const { t } = useTranslation();
  const values = only ?? CHOICES[group];
  return (
    <Select {...rest}>
      {empty !== undefined && <option value="" className="hint">{empty}</option>}
      {values.map((v) => (
        <option key={v} value={v}>
          {t(`choices.${group}.${v}`)}
        </option>
      ))}
    </Select>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-sm font-medium text-wood">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-wood-soft">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-bad">{error}</span>}
    </label>
  );
}

export function Check({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  return (
    <span className="inline-flex items-center gap-2">
      <input id={id} type="checkbox" className="h-4 w-4 rounded accent-door" {...rest} />
      <label htmlFor={id} className="cursor-pointer select-none">
        {label}
      </label>
    </span>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-xl border border-sand bg-white/70 shadow-[0_1px_0_#ead9c2]", className)}>{children}</div>;
}

export function Badge({ status, group, children }: { status?: string; group?: ChoiceGroup; children?: ReactNode }) {
  const { t } = useTranslation();
  const tones = {
    ok: "bg-ok/10 text-ok",
    warn: "bg-warn/10 text-warn",
    bad: "bg-bad/10 text-bad",
    info: "bg-wood text-cream",
    muted: "bg-sand text-wood",
  };
  return (
    <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[status ? tone(status) : "muted"])}>
      {children ?? (group && status ? t(`choices.${group}.${status}`) : status)}
    </span>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  return (
    <span
      className={cx("inline-block animate-spin rounded-full border-2 border-current border-t-transparent", small ? "h-4 w-4" : "h-6 w-6")}
      role="status"
    />
  );
}

export function Loading() {
  const { t } = useTranslation();
  const asleep = useServerStatus() !== "up";
  if (asleep) return <Waking />;
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-wood-soft">
      <Spinner /> {t("common.loading")}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-sand bg-sand-light/40 px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mt-2 text-wood-soft">{children}</div>}
    </div>
  );
}

export function Alert({ kind = "bad", children }: { kind?: "bad" | "ok" | "warn" | "info"; children: ReactNode }) {
  const s = {
    bad: "border-bad/30 bg-bad/5 text-bad",
    ok: "border-ok/30 bg-ok/5 text-ok",
    warn: "border-warn/30 bg-warn/5 text-warn",
    info: "border-sand bg-sand-light text-wood",
  }[kind];
  return <div className={cx("rounded-lg border px-4 py-3 text-sm", s)}>{children}</div>;
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {sub && <p className="text-wood-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose(): void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        "m-auto w-[calc(100%-2rem)] rounded-2xl border border-sand bg-cream p-0 text-wood shadow-2xl backdrop:bg-wood/50",
        wide ? "max-w-3xl" : "max-w-lg",
      )}
    >
      {open && (
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <h2 className="text-xl font-bold">{title}</h2>
            <button onClick={onClose} className="rounded-lg px-2 text-2xl leading-none text-wood-soft hover:bg-sand-light" aria-label="close">
              ×
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Stars({ value, onChange, size = "md" }: { value: number; onChange?: (v: number) => void; size?: "sm" | "md" | "lg" }) {
  const s = { sm: "text-sm", md: "text-lg", lg: "text-3xl" }[size];
  return (
    <span className={cx("inline-flex", s)} aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          disabled={!onChange}
          onClick={() => onChange?.(i)}
          className={cx(i <= Math.round(value) ? "text-door" : "text-sand", onChange && "cursor-pointer hover:scale-110")}
        >
          ★
        </button>
      ))}
    </span>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange(v: T): void }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-sand">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={cx(
            "-mb-px whitespace-nowrap border-b-2 px-4 py-2 font-medium",
            value === tab.id ? "border-door text-door" : "border-transparent text-wood-soft hover:text-wood",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Feature({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5", on ? "text-wood" : "text-wood-soft/60 line-through")}>
      <span className={on ? "text-ok" : "text-wood-soft/50"}>{on ? "✓" : "✕"}</span>
      {label}
    </span>
  );
}

// --- Toasts -------------------------------------------------------------------
type Toast = { id: number; text: string; kind: "ok" | "bad" };
const ToastCtx = createContext<(text: string, kind?: Toast["kind"]) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast["kind"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, text, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2" aria-live="polite">
        {items.map((x) => (
          <div key={x.id} className={cx("rounded-lg px-4 py-3 text-white shadow-lg", x.kind === "ok" ? "bg-wood" : "bg-bad")}>
            {x.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
