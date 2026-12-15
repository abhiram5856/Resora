import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}

const BTN_VARIANTS: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: "bg-brand text-white border border-brand hover:bg-brand-hover",
  secondary: "bg-card text-ink border border-line hover:border-line-strong hover:bg-subtle",
  ghost: "bg-transparent text-ink-2 border border-transparent hover:bg-subtle hover:text-ink",
  danger: "bg-miss-soft text-miss-text border border-miss-line hover:brightness-95",
};

const BTN_SIZES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-7 px-2.5 text-xs",
  md: "h-8 px-3.5 text-xs",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${BTN_VARIANTS[variant]} ${BTN_SIZES[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block space-y-1 text-xs ${className}`}>
      <span className="flex items-center justify-between font-medium text-ink-2">
        <span>{label}</span>
        {hint && <span className="font-mono text-[11px] text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

const INPUT_BASE =
  "w-full rounded border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink outline-none transition focus:border-brand focus:bg-card";

export function TextInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${INPUT_BASE} ${className}`} />;
}

export function SelectInput({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`${INPUT_BASE} ${className}`}>
      {children}
    </select>
  );
}

export function TextArea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${INPUT_BASE} font-mono ${className}`} />;
}

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

export function Tabs<T extends string>({
  items,
  active,
  onChange,
}: {
  items: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap border-b border-line" role="tablist">
      {items.map((item) => {
        const isActive = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`relative cursor-pointer px-3.5 py-2 text-xs font-medium whitespace-nowrap transition ${
              isActive ? "text-ink" : "text-ink-2 hover:text-ink"
            }`}
          >
            {item.label}
            {isActive && <span className="absolute right-1.5 bottom-0 left-1.5 h-0.5 bg-brand" />}
          </button>
        );
      })}
    </div>
  );
}

export interface StatItem {
  label: string;
  value: string | number;
  detail?: string;
  tone?: "default" | "positive" | "warn" | "danger" | "accent";
}

const STAT_TONE: Record<NonNullable<StatItem["tone"]>, string> = {
  default: "text-ink",
  positive: "text-hit-text",
  warn: "text-evict-text",
  danger: "text-miss-text",
  accent: "text-brand-text",
};

/** Single hairline-divided metric strip avoiding repetitive isolated KPI cards. */
export function StatStrip({ items }: { items: StatItem[] }) {
  return (
    <div
      className="grid divide-y divide-line rounded border border-line bg-card sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0"
    >
      {items.map((item) => (
        <div key={item.label} className="px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-ink-3">{item.label}</div>
          <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${STAT_TONE[item.tone ?? "default"]}`}>
            {item.value}
          </div>
          {item.detail && <div className="mt-0.5 truncate text-[11px] text-ink-3">{item.detail}</div>}
        </div>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-ink">{title}</h1>
        <p className="mt-0.5 text-xs text-ink-2">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function ChartPanel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded border border-line bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h3 className="text-xs font-semibold text-ink">{title}</h3>
          {subtitle && <p className="text-[11px] text-ink-3">{subtitle}</p>}
        </div>
        {action && <div>{action}</div>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function StatusTag({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "positive" | "warn" | "danger" | "accent";
  children: ReactNode;
}) {
  const styles = {
    neutral: "border-line bg-subtle text-ink-2",
    positive: "border-hit-line bg-hit-soft text-hit-text",
    warn: "border-evict-line bg-evict-soft text-evict-text",
    danger: "border-miss-line bg-miss-soft text-miss-text",
    accent: "border-brand-line bg-brand-soft text-brand-text",
  };
  return (
    <span className={`inline-block rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-medium ${styles[tone]}`}>
      {children}
    </span>
  );
}
