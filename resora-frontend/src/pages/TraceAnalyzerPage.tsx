import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  Upload,
} from "lucide-react";
import { downloadCsv } from "../utils/csvExport";
import { ChartPanel, PageHeader, StatStrip } from "../components/ui/Primitives";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ApiError,
  analyzeTraceCsvFile,
  analyzeTraceCsvText,
  fetchSampleTrace,
  saveHistoryRun,
} from "../services/api";
import type { TraceAnalyzeResponse } from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  formatHitRatio,
} from "../utils/cacheHelpers";
import { VerdictStrip } from "../components/shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

interface TraceAnalyzerPageProps {
  onSendTraceToCache: (keys: string[], mode: "compare" | "optimizer") => void;
}

export function TraceAnalyzerPage({ onSendTraceToCache }: TraceAnalyzerPageProps) {
  const [csvText, setCsvText] = useState<string>(
    "timestamp,key,size_bytes,operation,client_id\n2026-06-01T10:00:00Z,SKU-A,256,GET,10.0.0.1\n2026-06-01T10:00:01Z,SKU-B,512,GET,10.0.0.2\n2026-06-01T10:00:02Z,SKU-A,256,GET,10.0.0.1\n2026-06-01T10:00:03Z,SKU-C,128,GET,10.0.0.3\n2026-06-01T10:00:04Z,SKU-A,256,GET,10.0.0.1"
  );
  const [traceName, setTraceName] = useState<string>("inline-trace.csv");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [allowInvalidRows, setAllowInvalidRows] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TraceAnalyzeResponse | null>(null);

  async function loadSample(kind: "zipf_burst" | "sequential_scan" | "malformed_demo") {
    setError(null);
    setSelectedFile(null);
    try {
      const sample = await fetchSampleTrace(kind);
      setCsvText(sample.csvText);
      setTraceName(sample.filename);
      setAllowInvalidRows(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load sample CSV.");
    }
  }

  async function runAnalysis(forceAllowInvalid?: boolean) {
    const allowInvalid = forceAllowInvalid ?? allowInvalidRows;
    setLoading(true);
    setError(null);
    try {
      const res = selectedFile
        ? await analyzeTraceCsvFile(selectedFile, allowInvalid)
        : await analyzeTraceCsvText({
            csvText,
            allowInvalidRows: allowInvalid,
            traceName,
          });
      setResult(res);
      if (res.analysis) {
        saveHistoryRun({
          module: "trace",
          title: `Trace ${res.traceName} (${res.analysis.classification.label})`,
          summary: {
            totalRequests: res.analysis.summary.totalRequests,
            uniqueKeys: res.analysis.summary.uniqueKeys,
            classification: res.analysis.classification.label,
          },
          payload: { summary: res.analysis.summary },
        }).catch(() => {});
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Trace analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  const analysis = result?.analysis ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Workload & Request Trace Analyzer"
        description="Strict CSV validation (max 10 MB / 250,000 rows), popularity skew, temporal locality, O(N log N) Fenwick reuse distance, and Cache Engine replay."
      />

      <section className="space-y-3 rounded-md border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-line bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-text hover:brightness-95">
              <Upload className="h-3.5 w-3.5" />
              {selectedFile ? selectedFile.name : "Upload CSV File"}
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  if (f) setTraceName(f.name);
                }}
              />
            </label>
            {selectedFile && (
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="cursor-pointer text-xs text-ink-2 underline"
              >
                Use text editor instead
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void loadSample("zipf_burst")}
              className="cursor-pointer rounded-md border border-line bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:border-brand hover:text-ink"
            >
              Sample: E-Commerce Skew + Burst
            </button>
            <button
              type="button"
              onClick={() => void loadSample("sequential_scan")}
              className="cursor-pointer rounded-md border border-line bg-subtle px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:border-brand hover:text-ink"
            >
              Sample: Sequential Scan
            </button>
            <button
              type="button"
              onClick={() => void loadSample("malformed_demo")}
              className="cursor-pointer rounded-md border border-evict-line bg-evict-soft px-2.5 py-1 text-[11px] font-medium text-evict-text hover:brightness-95"
            >
              Sample: Malformed CSV Test
            </button>
          </div>
        </div>

        {!selectedFile && (
          <div className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">
              CSV Content (required: <code>timestamp,key</code> · optional: <code>size_bytes,operation,client_id</code>)
            </span>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 font-mono text-xs text-ink outline-none focus:border-brand"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-2">
            <input
              type="checkbox"
              checked={allowInvalidRows}
              onChange={(e) => setAllowInvalidRows(e.target.checked)}
              className="rounded border-line-strong accent-brand"
            />
            Analyze valid rows if malformed rows are present (still reports every invalid row)
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={() => void runAnalysis()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Analyze Trace
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
      </section>

      {loading && <LoadingPanel title="Validating CSV and computing reuse distances..." />}

      {!loading && !result && (
        <EmptyStateCard
          icon={FileSpreadsheet}
          title="Upload a CSV request log or load a sample trace"
          description="RESORA strictly validates every row, calculates reuse distances and working-set curves, and lets you replay the trace in Module B."
        />
      )}

      {!loading && result && result.validation.invalidRows > 0 && (
        <section className="space-y-3 rounded-md border border-miss-line bg-miss-soft/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-miss-text">
              <AlertTriangle className="h-4 w-4" />
              Strict CSV Validation Report: {result.validation.invalidRows} invalid row(s) detected out of{" "}
              {result.validation.totalRows}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    `resora-validation-errors-${result.traceName}.csv`,
                    ["line_number", "category", "reason", "raw_row"],
                    result.validation.errors.map((e) => [
                      e.lineNumber,
                      e.category,
                      e.reason,
                      e.rawRow,
                    ])
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-miss-line bg-card px-2.5 py-1 text-xs font-medium text-miss-text hover:bg-subtle"
              >
                <Download className="h-3 w-3" />
                Download Errors CSV
              </button>
              {result.status === "validation_failed" && result.validation.validRows > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setAllowInvalidRows(true);
                    void runAnalysis(true);
                  }}
                  className="cursor-pointer rounded-md border border-miss-line bg-card px-3 py-1 text-xs font-semibold text-miss-text hover:bg-subtle"
                >
                  Proceed with {result.validation.validRows} valid row(s)
                </button>
              )}
            </div>
          </div>

          <div className="max-h-52 overflow-auto rounded-lg border border-miss-line bg-card">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle text-ink-3">
                <tr>
                  <th className="px-3 py-1.5">Line #</th>
                  <th className="px-3 py-1.5">Category</th>
                  <th className="px-3 py-1.5">Reason</th>
                  <th className="px-3 py-1.5">Raw Row</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.validation.errors.map((err, i) => (
                  <tr key={`${err.lineNumber}-${i}`}>
                    <td className="px-3 py-1.5 font-mono tabular-nums text-ink">{err.lineNumber}</td>
                    <td className="px-3 py-1.5 font-semibold text-miss-text">{err.category}</td>
                    <td className="px-3 py-1.5 text-ink-2">{err.reason}</td>
                    <td className="px-3 py-1.5 font-mono text-[11px] text-ink-3">{err.rawRow}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && analysis && (
        <>
          <VerdictStrip
            tone="success"
            title={`Classification: ${analysis.classification.label} · Recommended Policy: ${analysis.classification.recommendedCachePolicy}`}
            detail={analysis.classification.rationale}
            action={
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `resora-trace-report-${result?.traceName || "trace"}.csv`,
                      ["section", "metric_or_key", "value_or_count", "detail"],
                      [
                        ["summary", "total_requests", analysis.summary.totalRequests, ""],
                        ["summary", "unique_keys", analysis.summary.uniqueKeys, ""],
                        ["summary", "repeat_ratio", analysis.summary.repeatAccessRatio.toFixed(6), ""],
                        ["summary", "top_10_pct_share", analysis.summary.top10PercentKeyShare.toFixed(6), ""],
                        ["summary", "temporal_locality_w10", analysis.summary.temporalLocalityWindow10.toFixed(6), ""],
                        ["classification", analysis.classification.label, analysis.classification.recommendedCachePolicy, analysis.classification.rationale],
                        ...analysis.topKeys.map((k) => ["top_key", k.key, k.count, `${k.sharePercent.toFixed(2)}%`]),
                        ...analysis.reuseDistance.lruEffectivenessCurve.map((c) => [
                          "mattson_lru",
                          `cap=${c.capacity}`,
                          c.estimatedHitRatio.toFixed(6),
                          `${c.estimatedHits} hits`,
                        ]),
                      ]
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-line bg-card px-2.5 py-1.5 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </button>
                <button
                  type="button"
                  onClick={() => onSendTraceToCache(analysis.replay.keys, "compare")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-brand px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-hover"
                >
                  Compare in Cache Engine <ArrowRight className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onSendTraceToCache(analysis.replay.keys, "optimizer")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand-line bg-card px-2.5 py-1.5 text-xs font-semibold text-brand-text"
                >
                  Optimize Cache Capacity <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            }
          />

          <StatStrip
            items={[
              {
                label: "Valid Requests",
                value: analysis.summary.totalRequests.toLocaleString(),
                detail: `${result?.validation.invalidRows ?? 0} malformed rejected`,
              },
              {
                label: "Unique Keys",
                value: analysis.summary.uniqueKeys.toLocaleString(),
              },
              {
                label: "Repeat Access Ratio",
                value: formatHitRatio(analysis.summary.repeatAccessRatio, 1),
                tone: "accent",
              },
              {
                label: "Top 10% Key Share",
                value: formatHitRatio(analysis.summary.top10PercentKeyShare, 1),
                tone: "warn",
              },
              {
                label: "Temporal Locality (w=10)",
                value: formatHitRatio(analysis.summary.temporalLocalityWindow10, 1),
              },
              {
                label: "Median Reuse Distance",
                value: analysis.reuseDistance.medianReuseDistance ?? "Cold",
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ChartPanel
              title="Reuse-Distance Distribution"
              subtitle="Intervening distinct keys before repeat access of the same key."
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.reuseDistance.histogram}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="bucket" tick={AXIS_TICK_STYLE} angle={-15} textAnchor="end" height={45} />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" fill={CHART_SERIES_COLORS.brand} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Estimated LRU Hit Ratio Curve (Mattson)"
              subtitle="Derived directly from the Fenwick reuse-distance distribution."
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={analysis.reuseDistance.lruEffectivenessCurve.map((c) => ({
                      capacity: c.capacity,
                      "Estimated Hit %": Number((c.estimatedHitRatio * 100).toFixed(2)),
                    }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="capacity" tick={AXIS_TICK_STYLE} />
                    <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Line
                      type="monotone"
                      dataKey="Estimated Hit %"
                      stroke={CHART_SERIES_COLORS.hit}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Top Accessed Keys & Skew"
              subtitle="Highest-frequency request identifiers in valid trace rows."
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.topKeys}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="key" tick={AXIS_TICK_STYLE} angle={-15} textAnchor="end" height={45} />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar dataKey="count" fill={CHART_SERIES_COLORS.terra} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>

            <ChartPanel
              title="Working-Set Growth Over Time"
              subtitle="Cumulative distinct keys encountered across trace sequence."
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analysis.workingSetCurve}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                    <XAxis dataKey="requestsProcessed" tick={AXIS_TICK_STYLE} />
                    <YAxis tick={AXIS_TICK_STYLE} />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Area
                      type="monotone"
                      dataKey="uniqueWorkingSet"
                      stroke={CHART_SERIES_COLORS.brand}
                      fill={CHART_SERIES_COLORS.brand}
                      fillOpacity={0.18}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartPanel>
          </div>

          <section className="rounded-md border border-line bg-surface">
            <div className="border-b border-line px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-ink">
                Trace Metric Definitions &amp; Modeling Basis
              </h3>
              <p className="text-[11px] text-ink-3">{analysis.reuseDistance.effectivenessAssumption}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-subtle text-[11px] text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Metric</th>
                    <th className="px-3 py-2 font-medium">Definition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {Object.entries(analysis.metricDefinitions).map(([k, v]) => (
                    <tr key={k}>
                      <td className="px-3 py-2 font-mono font-medium text-ink">{k}</td>
                      <td className="px-3 py-2 text-ink-2">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
