import { useState } from "react";
import { Download, Loader2, Network, Play, Plus, Trash2 } from "lucide-react";
import { downloadCsv } from "../utils/csvExport";
import { ChartPanel, PageHeader, StatusTag } from "../components/ui/Primitives";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, compareLoadBalancers, saveHistoryRun } from "../services/api";
import type {
  LbAlgorithm,
  LbFailureEventInput,
  LbServerInput,
  LbSimResult,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
} from "../utils/cacheHelpers";
import { AssumptionBadge, VerdictStrip } from "../components/shared/InsightComponents";
import { EmptyStateCard, ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

const LB_ALGOS: { id: LbAlgorithm; label: string }[] = [
  { id: "ROUND_ROBIN", label: "Round Robin" },
  { id: "WEIGHTED_ROUND_ROBIN", label: "Weighted Round Robin" },
  { id: "LEAST_CONNECTIONS", label: "Least Connections" },
  { id: "RANDOM", label: "Random" },
  { id: "LEAST_RESPONSE_TIME", label: "Least Response Time" },
  { id: "IP_HASH", label: "IP Hash" },
];

const DEFAULT_SERVERS: LbServerInput[] = [
  { id: "srv-1", capacity: 12, weight: 3, baseLatencyMs: 15, latencyPenaltyPerConnMs: 4, initialStatus: "healthy" },
  { id: "srv-2", capacity: 6, weight: 2, baseLatencyMs: 25, latencyPenaltyPerConnMs: 6, initialStatus: "healthy" },
  { id: "srv-3", capacity: 3, weight: 1, baseLatencyMs: 40, latencyPenaltyPerConnMs: 8, initialStatus: "healthy" },
];

const DEFAULT_EVENTS: LbFailureEventInput[] = [
  { atRequestIndex: 80, serverId: "srv-2", newStatus: "down" },
  { atRequestIndex: 180, serverId: "srv-2", newStatus: "healthy" },
];

export function LoadBalancerPage() {
  const [algoA, setAlgoA] = useState<LbAlgorithm>("ROUND_ROBIN");
  const [algoB, setAlgoB] = useState<LbAlgorithm>("LEAST_CONNECTIONS");
  const [servers, setServers] = useState<LbServerInput[]>(DEFAULT_SERVERS);
  const [events, setEvents] = useState<LbFailureEventInput[]>(DEFAULT_EVENTS);
  const [numRequests, setNumRequests] = useState(250);
  const [rpsPerTick, setRpsPerTick] = useState(8);
  const [baseDurTicks, setBaseDurTicks] = useState(2);
  const [jitter, setJitter] = useState(2);
  const [clientPool, setClientPool] = useState(40);
  const [seed, setSeed] = useState(42);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<string>("");
  const [results, setResults] = useState<LbSimResult[]>([]);

  async function runCompare() {
    setLoading(true);
    setError(null);
    try {
      const res = await compareLoadBalancers({
        algorithmA: algoA,
        algorithmB: algoB,
        servers,
        numRequests,
        rpsPerTick,
        baseDurationTicks: baseDurTicks,
        durationJitter: jitter,
        clientPoolSize: clientPool,
        seed,
        failureEvents: events,
      });
      setVerdict(res.verdict);
      setResults(res.results);
      saveHistoryRun({
        module: "load_balancer",
        title: `LB A/B: ${algoA} vs ${algoB} (${numRequests} reqs)`,
        summary: { verdict: res.verdict },
        payload: { results: res.results.map((r) => ({ algo: r.algorithm, metrics: r.metrics })) },
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Load balancer simulation failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Load Balancing & Traffic Distribution Lab"
        description="A/B compare two routing algorithms against the exact same request stream, server capacities, weights, and mid-stream node outages."
      />

      <section className="space-y-4 rounded-md border border-line bg-surface p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Algorithm A</span>
            <select
              value={algoA}
              onChange={(e) => setAlgoA(e.target.value as LbAlgorithm)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink"
            >
              {LB_ALGOS.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Algorithm B</span>
            <select
              value={algoB}
              onChange={(e) => setAlgoB(e.target.value as LbAlgorithm)}
              className="w-full rounded-lg border border-line bg-subtle px-2.5 py-2 text-xs text-ink"
            >
              {LB_ALGOS.map((a) => (
                <option key={a.id} value={a.id}>{a.label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Requests</span>
            <input
              type="number"
              min={10}
              max={20000}
              value={numRequests}
              onChange={(e) => setNumRequests(Math.max(10, Number(e.target.value) || 10))}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Req / Tick</span>
            <input
              type="number"
              min={1}
              value={rpsPerTick}
              onChange={(e) => setRpsPerTick(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Duration + Jitter</span>
            <div className="flex gap-1">
              <input
                type="number"
                min={1}
                value={baseDurTicks}
                onChange={(e) => setBaseDurTicks(Math.max(1, Number(e.target.value) || 1))}
                className="w-1/2 rounded-lg border border-line bg-subtle px-2 py-2 text-xs text-ink"
              />
              <input
                type="number"
                min={0}
                value={jitter}
                onChange={(e) => setJitter(Math.max(0, Number(e.target.value) || 0))}
                className="w-1/2 rounded-lg border border-line bg-subtle px-2 py-2 text-xs text-ink"
              />
            </div>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-medium text-ink-2">Client IPs / Seed</span>
            <div className="flex gap-1">
              <input
                type="number"
                min={1}
                value={clientPool}
                onChange={(e) => setClientPool(Math.max(1, Number(e.target.value) || 1))}
                className="w-1/2 rounded-lg border border-line bg-subtle px-2 py-2 text-xs text-ink"
              />
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value) || 42)}
                className="w-1/2 rounded-lg border border-line bg-subtle px-2 py-2 text-xs text-ink"
              />
            </div>
          </label>
        </div>

        {/* Backend Server Pool */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">Backend Server Pool</span>
            <button
              type="button"
              onClick={() =>
                setServers((prev) => [
                  ...prev,
                  {
                    id: `srv-${prev.length + 1}`,
                    capacity: 10,
                    weight: 1,
                    baseLatencyMs: 20,
                    latencyPenaltyPerConnMs: 5,
                    initialStatus: "healthy",
                  },
                ])
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-line bg-subtle px-2.5 py-1 text-xs font-medium text-ink"
            >
              <Plus className="h-3 w-3" /> Add Server
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-left text-xs">
              <thead className="bg-subtle text-ink-3">
                <tr>
                  <th className="px-3 py-1.5">Server ID</th>
                  <th className="px-3 py-1.5">Capacity</th>
                  <th className="px-3 py-1.5">Weight</th>
                  <th className="px-3 py-1.5">Base Latency (ms)</th>
                  <th className="px-3 py-1.5">Initial Health</th>
                  <th className="px-3 py-1.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {servers.map((s, i) => (
                  <tr key={`${s.id}-${i}`}>
                    <td className="px-3 py-1.5 font-mono font-semibold">{s.id}</td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={1}
                        value={s.capacity}
                        onChange={(e) =>
                          setServers((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, capacity: Math.max(1, Number(e.target.value) || 1) } : x
                            )
                          )
                        }
                        className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={1}
                        value={s.weight}
                        onChange={(e) =>
                          setServers((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, weight: Math.max(1, Number(e.target.value) || 1) } : x
                            )
                          )
                        }
                        className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={1}
                        value={s.baseLatencyMs}
                        onChange={(e) =>
                          setServers((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, baseLatencyMs: Math.max(1, Number(e.target.value) || 1) } : x
                            )
                          )
                        }
                        className="w-20 rounded border border-line bg-subtle px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <select
                        value={s.initialStatus}
                        onChange={(e) =>
                          setServers((prev) =>
                            prev.map((x, idx) =>
                              idx === i ? { ...x, initialStatus: e.target.value as "healthy" | "down" } : x
                            )
                          )
                        }
                        className="rounded border border-line bg-subtle px-2 py-1 text-xs"
                      >
                        <option value="healthy">healthy</option>
                        <option value="down">down</option>
                      </select>
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setServers((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev))
                        }
                        className="cursor-pointer text-ink-3 hover:text-miss"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Failure/Recovery Events */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-ink">Scheduled Events:</span>
            {events.map((ev, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1.5 rounded border border-line bg-subtle px-2 py-1 text-[11px]"
              >
                req #{ev.atRequestIndex}: {ev.serverId} → <strong>{ev.newStatus}</strong>
                <button
                  type="button"
                  onClick={() => setEvents((prev) => prev.filter((_, idx) => idx !== i))}
                  className="cursor-pointer text-ink-3 hover:text-miss"
                >
                  ×
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={() =>
                setEvents((prev) => [
                  ...prev,
                  { atRequestIndex: 100, serverId: servers[0]?.id || "srv-1", newStatus: "down" },
                ])
              }
              className="cursor-pointer rounded border border-line px-2 py-0.5 text-[11px] text-ink-2 hover:text-ink"
            >
              + Failure Event
            </button>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void runCompare()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            Compare {algoA} vs {algoB}
          </button>
        </div>

        {error && <ErrorBanner message={error} />}
      </section>

      {loading && <LoadingPanel title="Simulating traffic & failure events..." />}

      {!loading && results.length === 0 && (
        <EmptyStateCard
          icon={Network}
          title="Compare two load balancing strategies"
          description="Test heterogeneous server capacities, server crashes, recovery events, and traffic distribution fairness."
        />
      )}

      {!loading && results.length > 0 && (
        <>
          <VerdictStrip
            tone="success"
            title={verdict}
            action={
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    "resora-load-balancer-report.csv",
                    [
                      "algorithm",
                      "server_id",
                      "capacity",
                      "weight",
                      "assigned_requests",
                      "share_percent",
                      "failed_requests",
                      "peak_utilization_pct",
                      "avg_simulated_latency_ms",
                      "final_status",
                    ],
                    results.flatMap((r) =>
                      r.servers.map((s) => [
                        r.algorithm,
                        s.id,
                        s.capacity,
                        s.weight,
                        s.assignedRequests,
                        s.sharePercent.toFixed(2),
                        s.failedRequests,
                        s.peakUtilizationPct.toFixed(2),
                        s.avgSimulatedLatencyMs.toFixed(2),
                        s.finalStatus,
                      ])
                    )
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink hover:border-brand hover:text-brand-text"
              >
                <Download className="h-3.5 w-3.5" />
                Download CSV
              </button>
            }
          />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {results.map((r) => (
              <section key={r.algorithm} className="space-y-3 rounded-md border border-line bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[14px] font-semibold text-ink">{r.playbook.name}</h2>
                  <StatusTag tone={r.metrics.failedRequests === 0 ? "positive" : "danger"}>
                    {r.metrics.failedRequests} failed · {r.metrics.avgSimulatedLatencyMs.toFixed(1)} ms avg
                  </StatusTag>
                </div>

                <div className="grid grid-cols-4 divide-x divide-line overflow-hidden rounded border border-line bg-canvas text-xs tabular-nums">
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Succeeded</p>
                    <p className="font-mono font-semibold text-hit-text">{r.metrics.succeededRequests}</p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Failed</p>
                    <p className="font-mono font-semibold text-miss-text">{r.metrics.failedRequests}</p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Max Util</p>
                    <p className="font-mono font-semibold text-ink">{r.metrics.maxServerUtilizationPct.toFixed(1)}%</p>
                  </div>
                  <div className="p-2.5">
                    <p className="text-[11px] text-ink-3">Imbalance CV</p>
                    <p className="font-mono font-semibold text-ink">{r.metrics.unbalancedWorkloadPct.toFixed(1)}%</p>
                  </div>
                </div>

                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={r.servers}>
                      <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                      <XAxis dataKey="id" tick={AXIS_TICK_STYLE} />
                      <YAxis tick={AXIS_TICK_STYLE} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      <Bar dataKey="assignedRequests" name="Assigned" fill={CHART_SERIES_COLORS.brand} />
                      <Bar dataKey="failedRequests" name="Failed" fill={CHART_SERIES_COLORS.miss} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="overflow-x-auto rounded border border-line">
                  <table className="w-full text-left text-[11px] tabular-nums">
                    <thead className="border-b border-line bg-subtle text-ink-3">
                      <tr>
                        <th className="px-2.5 py-1.5 font-medium">Server</th>
                        <th className="px-2.5 py-1.5 font-medium">Health</th>
                        <th className="px-2.5 py-1.5 font-medium">Assigned</th>
                        <th className="px-2.5 py-1.5 font-medium">Peak Util</th>
                        <th className="px-2.5 py-1.5 font-medium">Failed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {r.servers.map((sv) => (
                        <tr key={sv.id}>
                          <td className="px-2.5 py-1 font-mono font-medium text-ink">{sv.id}</td>
                          <td className="px-2.5 py-1 font-mono">
                            <span className={sv.finalStatus === "healthy" ? "text-hit-text" : "text-miss-text"}>
                              {sv.finalStatus}
                            </span>
                          </td>
                          <td className="px-2.5 py-1 font-mono text-ink-2">{sv.assignedRequests}</td>
                          <td className="px-2.5 py-1 font-mono text-ink-2">{sv.peakUtilizationPct.toFixed(1)}%</td>
                          <td className="px-2.5 py-1 font-mono text-miss-text">{sv.failedRequests}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-1 rounded border border-line bg-canvas p-3 text-[11px] text-ink-2">
                  <p>
                    <strong className="text-hit-text">Best when:</strong> {r.playbook.whenBest}
                  </p>
                  <p>
                    <strong className="text-miss-text">Performs poorly when:</strong> {r.playbook.whenPoor}
                  </p>
                </div>
              </section>
            ))}
          </div>

          <ChartPanel
            title={`Server Utilization Over Time (${results[1].algorithm})`}
            subtitle="Per-node load percentage progression across the simulated request timeline."
          >
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={results[1].timeline}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                  <XAxis dataKey="tick" tick={AXIS_TICK_STYLE} />
                  <YAxis domain={[0, 100]} unit="%" tick={AXIS_TICK_STYLE} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  {servers.map((s, idx) => (
                    <Line
                      key={s.id}
                      type="monotone"
                      dataKey={s.id}
                      stroke={idx === 0 ? "#0f766e" : idx === 1 ? "#c2410c" : "#059669"}
                      strokeWidth={2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartPanel>

          <AssumptionBadge label="Proxy Simulation" text={results[0].simulationAssumption} />
        </>
      )}
    </div>
  );
}
