import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorBanner({
  message,
  onRetry,
  retryLabel = "Retry",
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded border border-miss-line bg-miss-soft px-3.5 py-2 text-xs text-miss-text"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-miss" />
        <p>{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-miss-line bg-card px-2.5 py-1 text-xs font-medium text-miss-text hover:bg-subtle"
        >
          <RefreshCw className="h-3 w-3" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

interface LoadingPanelProps {
  title?: string;
  description?: string;
}

export function LoadingPanel({
  title = "Executing...",
  description,
}: LoadingPanelProps) {
  return (
    <div className="flex min-h-32 flex-col items-center justify-center rounded border border-line bg-card px-4 py-6 text-center">
      <Loader2 className="h-4 w-4 animate-spin text-brand" />
      <p className="mt-2.5 text-xs font-medium text-ink">{title}</p>
      {description && (
        <p className="mt-1 max-w-md text-[11px] text-ink-2">{description}</p>
      )}
    </div>
  );
}

interface EmptyStateCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  minHeightClass?: string;
  action?: React.ReactNode;
}

export function EmptyStateCard({
  icon: Icon,
  title,
  description,
  minHeightClass = "min-h-36",
  action,
}: EmptyStateCardProps) {
  return (
    <div
      className={`flex ${minHeightClass} flex-col items-center justify-center rounded border border-dashed border-line-strong bg-subtle/50 px-4 py-6 text-center`}
    >
      <Icon className="h-4 w-4 text-ink-3" />
      <p className="mt-2.5 text-xs font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-md text-[11px] text-ink-2">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
