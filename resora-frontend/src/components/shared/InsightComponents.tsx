import { Info } from "lucide-react";

interface VerdictStripProps {
  tone?: "neutral" | "accent" | "success" | "warn";
  title: string;
  detail?: string;
  action?: React.ReactNode;
}

const TONE_STYLE: Record<NonNullable<VerdictStripProps["tone"]>, string> = {
  neutral: "border-line border-l-line-strong bg-card",
  accent: "border-line border-l-brand bg-card",
  success: "border-line border-l-hit bg-card",
  warn: "border-line border-l-evict bg-card",
};

export function VerdictStrip({
  tone = "neutral",
  title,
  detail,
  action,
}: VerdictStripProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded border border-l-[3px] px-3.5 py-2 text-xs ${TONE_STYLE[tone]}`}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold text-ink">{title}</span>
        {detail && <span className="text-ink-2">{detail}</span>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface RatioSplitBarProps {
  hitRatio: number;
  hits?: number;
  misses?: number;
  heightClass?: string;
  showLabels?: boolean;
}

export function RatioSplitBar({
  hitRatio,
  hits,
  misses,
  heightClass = "h-1.5",
  showLabels = true,
}: RatioSplitBarProps) {
  const pct = Math.max(0, Math.min(100, hitRatio * 100));
  const missPct = Math.max(0, 100 - pct);

  return (
    <div className="space-y-1">
      <div
        className={`flex w-full overflow-hidden rounded-sm bg-muted ${heightClass}`}
        role="img"
        aria-label={`Hit ratio ${pct.toFixed(1)}%, miss ratio ${missPct.toFixed(1)}%`}
      >
        {pct > 0 && <div style={{ width: `${pct}%` }} className="h-full bg-hit" />}
        {missPct > 0 && <div style={{ width: `${missPct}%` }} className="h-full bg-miss/70" />}
      </div>

      {showLabels && (
        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
          <span className="font-medium text-hit-text">
            Hits {pct.toFixed(1)}%{hits !== undefined ? ` (${hits.toLocaleString()})` : ""}
          </span>
          <span className="text-ink-2">
            Misses {missPct.toFixed(1)}%{misses !== undefined ? ` (${misses.toLocaleString()})` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

export function AssumptionBadge({
  label,
  text,
}: {
  label: string;
  text: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded border border-line bg-subtle px-3 py-2 text-[11px] text-ink-2">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
      <div>
        <span className="font-semibold text-ink">{label}: </span>
        <span>{text}</span>
      </div>
    </div>
  );
}
