import { useCallback, useEffect, useState } from "react";
import { Download, Play, Plus, Trash2 } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, saveHistoryRun, simulateDistributed } from "../services/api";
import type {
  DistributedSimResponse,
  EdgeFailureEventInput,
  EdgeNodeInput,
} from "../types/resora";
import {
  AXIS_TICK_STYLE,
  CHART_SERIES_COLORS,
  CHART_TOOLTIP_STYLE,
  parseStrictInt,
} from "../utils/cacheHelpers";
import { downloadCsv } from "../utils/csvExport";
import {
  Button,
  ChartPanel,
  Field,
  PageHeader,
  SelectInput,
  StatStrip,
  StatusTag,
  TextInput,
} from "../components/ui/Primitives";
import { AssumptionBadge, VerdictStrip } from "../components/shared/InsightComponents";
import { ErrorBanner, LoadingPanel } from "../components/shared/StatusStates";

type ReplicationMode = "none" | "invalidate_on_write" | "async_replicate";

const DEFAULT_EDGES: EdgeNodeInput[] = [
  { id: "edge-us-east", region: "NA", cacheCapacity: 40, baseRttMs: 14, initialStatus: "healthy" },
  { id: "edge-eu-west", region: "EU", cacheCapacity: 35, baseRttMs: 18, initialStatus: "healthy" },
  { id: "edge-ap-south", region: "AP", cacheCapacity: 30, baseRttMs: 22, initialStatus: "healthy" },
];

const DEFAULT_FAILURES: EdgeFailureEventInput[] = [
  { atRequestIndex: 90, edgeId: "edge-ap-south", newStatus: "down" },
  { atRequestIndex: 210, edgeId: "edge-ap-south", newStatus: "healthy" },
];

interface EdgePresets {
  id: string;
  label: string;
  replicationMode: ReplicationMode;
  replicationLagTicks: number;
  originRttMs: number;
  ttlTicks: number;
  numRequests: number;
  writeRatio: number;
  keyUniverse: number;
  edges: EdgeNodeInput[];
  failureEvents: EdgeFailureEventInput[];
}

const PRESETS: EdgePresets[] = [
  {
    id: "ap-failover",
    label: "AP Outage + Failover",
    replicationMode: "invalidate_on_write",
    replicationLagTicks: 4,
    originRttMs: 95,
    ttlTicks: 80,
    numRequests: 300,
    writeRatio: 0.12,
    keyUniverse: 80,
    edges: DEFAULT_EDGES,
    failureEvents: DEFAULT_FAILURES,
  },
  {
    id: "read-heavy-cdn",
    label: "Global Read-Heavy",
    replicationMode: "async_replicate",
    replicationLagTicks: 6,
    originRttMs: 110,
    ttlTicks: 120,
    numRequests: 400,
    writeRatio: 0.05,
    keyUniverse: 100,
    edges: DEFAULT_EDGES,
    failureEvents: [],
  },
  {
    id: "stale-isolation",
    label: "Isolated Caches (Stale Writes)",
    replicationMode: "none",
    replicationLagTicks: 0,
    originRttMs: 85,
    ttlTicks: 150,
    numRequests: 300,
    writeRatio: 0.3,
    keyUniverse: 60,
    edges: DEFAULT_EDGES,
    failureEvents: [],
  },
];

export function DistributedLabPage() {
  const [edges, setEdges] = useState<EdgeNodeInput[]>(DEFAULT_EDGES);
  const [failureEvents, setFailureEvents] = useState<EdgeFailureEventInput[]>(DEFAULT_FAILURES);
  const [replicationMode, setReplicationMode] = useState<ReplicationMode>("invalidate_on_write");
  const [replicationLagInput, setReplicationLagInput] = useState<string>("4");
  const [originRttInput, setOriginRttInput] = useState<string>("95");
  const [ttlTicksInput, setTtlTicksInput] = useState<string>("80");
  const [numRequestsInput, setNumRequestsInput] = useState<string>("300");
  const [writeRatioInput, setWriteRatioInput] = useState<string>("0.12");
  const [keyUniverseInput, setKeyUniverseInput] = useState<string>("80");
  const [seedInput, setSeedInput] = useState<string>("42");

  const [result, setResult] = useState<DistributedSimResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const runSimulation = useCallback(async (override?: EdgePresets) => {
    const activeEdges = override?.edges ?? edges;
    const activeFailures = override?.failureEvents ?? failureEvents;
    const mode = override?.replicationMode ?? replicationMode;
    const lag = override ? override.replicationLagTicks : parseStrictInt(replicationLagInput);
    const originRtt = override ? override.originRttMs : Number(originRttInput);
    const ttl = override ? override.ttlTicks : parseStrictInt(ttlTicksInput);
    const numReq = override ? override.numRequests : parseStrictInt(numRequestsInput);
    const writeRatio = override ? override.writeRatio : Number(writeRatioInput);
    const keyUniv = override ? override.keyUniverse : parseStrictInt(keyUniverseInput);
    const seed = parseStrictInt(seedInput) ?? 42;

    if (activeEdges.length === 0) {
      setError("Define at least one edge PoP node.");
      return;
    }
    if (lag === null || lag < 0 || lag > 50) {
      setError("Replication lag must be an integer between 0 and 50 ticks.");
      return;
    }
    if (Number.isNaN(originRtt) || originRtt < 5 || originRtt > 1000) {
      setError("Origin RTT must be between 5 and 1000 ms.");
      return;
    }
    if (ttl === null || ttl < 1 || ttl > 5000) {
      setError("TTL ticks must be between 1 and 5000.");
      return;
    }
    if (numReq === null || numReq < 20 || numReq > 2000) {
      setError("Request volume must be between 20 and 2000.");
      return;
    }
    if (Number.isNaN(writeRatio) || writeRatio < 0 || writeRatio > 0.8) {
      setError("Write ratio must be between 0.0 and 0.8.");
      return;
    }
    if (keyUniv === null || keyUniv < 5 || keyUniv > 1000) {
      setError("Key universe must be between 5 and 1000.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await simulateDistributed({
        edges: activeEdges,
        originRttMs: originRtt,
        ttlTicks: ttl,
        replicationMode: mode,
        replicationLagTicks: lag,
        numRequests: numReq,
        writeRatio,
        keyUniverse: keyUniv,
        seed,
        failureEvents: activeFailures,
      });
      setResult(res);
      void saveHistoryRun({
        module: "distributed",
        title: `Distributed ${mode} (${activeEdges.length} edges, ${numReq} reqs)`,
        summary: {
          edgeHitRatio: res.metrics.edgeHitRatio,
          originTrafficReduction: res.metrics.originTrafficReduction,
          staleReads: res.metrics.staleReads,
          avgLatencyMs: res.metrics.avgLatencyMs,
        },
        payload: {
          replicationMode: mode,
          numRequests: numReq,
          edges: activeEdges,
          metrics: res.metrics,
        },
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Distributed simulation failed.");
    } finally {
      setLoading(false);
    }
  }, [
    edges,
    failureEvents,
    keyUniverseInput,
    numRequestsInput,
    originRttInput,
    replicationLagInput,
    replicationMode,
    seedInput,
    ttlTicksInput,
    writeRatioInput,
  ]);

  useEffect(() => {
    void runSimulation(PRESETS[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyPreset(preset: EdgePresets) {
    setEdges(preset.edges.map((e) => ({ ...e })));
    setFailureEvents(preset.failureEvents.map((f) => ({ ...f })));
    setReplicationMode(preset.replicationMode);
    setReplicationLagInput(String(preset.replicationLagTicks));
    setOriginRttInput(String(preset.originRttMs));
    setTtlTicksInput(String(preset.ttlTicks));
    setNumRequestsInput(String(preset.numRequests));
    setWriteRatioInput(String(preset.writeRatio));
    setKeyUniverseInput(String(preset.keyUniverse));
    void runSimulation(preset);
  }

  function addEdgeNode() {
    const idx = edges.length + 1;
    const regions = ["NA", "EU", "AP"];
    setEdges((prev) => [
      ...prev,
      {
        id: `edge-pop-${idx}`,
        region: regions[(idx - 1) % regions.length],
        cacheCapacity: 30,
        baseRttMs: 16,
        initialStatus: "healthy",
      },
    ]);
  }

  function addFailureEvent() {
    if (edges.length === 0) return;
    setFailureEvents((prev) => [
      ...prev,
      { atRequestIndex: 100, edgeId: edges[0].id, newStatus: "down" },
    ]);
  }

  function exportCsv() {
    if (!result) return;
    downloadCsv(
      `resora-distributed-${result.replicationMode}.csv`,
      [
        "edge_id",
        "region",
        "capacity",
        "final_status",
        "routed_requests",
        "hits",
        "misses",
        "stale_reads",
        "evictions",
        "expirations",
        "avg_latency_ms",
      ],
      result.edges.map((e) => [
        e.id,
        e.region,
        e.capacity,
        e.finalStatus,
        e.routedRequests,
        e.hits,
        e.misses,
        e.staleReads,
        e.evictions,
        e.expirations,
        e.avgLatencyMs.toFixed(2),
      ])
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Distributed Systems Lab"
        description="Simulate regional edge caches, write invalidation and replication modes, TTL expiration, and mid-stream edge node outages."
        actions={
          <>
            {PRESETS.map((p) => (
              <Button key={p.id} variant="secondary" size="sm" onClick={() => applyPreset(p)}>
                {p.label}
              </Button>
            ))}
            {result && (
              <Button variant="secondary" size="sm" onClick={exportCsv}>
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            )}
            <Button variant="primary" size="sm" disabled={loading} onClick={() => void runSimulation()}>
              <Play className="h-3.5 w-3.5" />
              {loading ? "Simulating..." : "Run Simulation"}
            </Button>
          </>
        }
      />

      {error && <ErrorBanner message={error} />}

      <div className="grid gap-4 lg:grid-cols-[370px_1fr]">
        {/* Configuration Panel */}
        <aside className="space-y-4">
          <section className="rounded-md border border-line bg-surface p-4 space-y-3">
            <h2 className="text-[13px] font-semibold text-ink">Traffic & Consistency Controls</h2>

            <Field label="Write Replication Mode">
              <SelectInput
                value={replicationMode}
                onChange={(e) => setReplicationMode(e.target.value as ReplicationMode)}
              >
                <option value="invalidate_on_write">Invalidate On Write (Strong-ish)</option>
                <option value="async_replicate">Async Replicate (Lag Window)</option>
                <option value="none">None (Isolated Edge Caches)</option>
              </SelectInput>
            </Field>

            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Origin RTT (ms)">
                <TextInput
                  value={originRttInput}
                  onChange={(e) => setOriginRttInput(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label="TTL (ticks)">
                <TextInput
                  value={ttlTicksInput}
                  onChange={(e) => setTtlTicksInput(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label="Requests">
                <TextInput
                  value={numRequestsInput}
                  onChange={(e) => setNumRequestsInput(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label="Write Ratio (0-0.8)">
                <TextInput
                  value={writeRatioInput}
                  onChange={(e) => setWriteRatioInput(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label="Async Lag (ticks)">
                <TextInput
                  value={replicationLagInput}
                  onChange={(e) => setReplicationLagInput(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label="Key Universe / Seed">
                <div className="grid grid-cols-2 gap-1.5">
                  <TextInput
                    value={keyUniverseInput}
                    onChange={(e) => setKeyUniverseInput(e.target.value)}
                    aria-label="Key universe"
                    className="font-mono tabular-nums"
                  />
                  <TextInput
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    aria-label="Seed"
                    className="font-mono tabular-nums"
                  />
                </div>
              </Field>
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">Edge PoP Nodes ({edges.length})</h2>
              <Button variant="ghost" size="sm" onClick={addEdgeNode} disabled={edges.length >= 6}>
                <Plus className="h-3.5 w-3.5" />
                Add PoP
              </Button>
            </div>

            <div className="space-y-2">
              {edges.map((edge, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-[1fr_54px_56px_54px_auto] items-center gap-1.5 rounded border border-line bg-canvas p-2 text-xs"
                >
                  <TextInput
                    value={edge.id}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, id: e.target.value } : row))
                      )
                    }
                    className="h-7 px-2 font-mono text-[11px]"
                  />
                  <SelectInput
                    value={edge.region}
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((row, i) => (i === idx ? { ...row, region: e.target.value } : row))
                      )
                    }
                    className="h-7 px-1 text-[11px]"
                  >
                    <option value="NA">NA</option>
                    <option value="EU">EU</option>
                    <option value="AP">AP</option>
                  </SelectInput>
                  <TextInput
                    type="number"
                    min={1}
                    value={edge.cacheCapacity}
                    title="Cache capacity"
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, cacheCapacity: Number(e.target.value) || 1 } : row
                        )
                      )
                    }
                    className="h-7 px-1.5 font-mono text-[11px]"
                  />
                  <TextInput
                    type="number"
                    min={1}
                    value={edge.baseRttMs}
                    title="Base RTT (ms)"
                    onChange={(e) =>
                      setEdges((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, baseRttMs: Number(e.target.value) || 1 } : row
                        )
                      )
                    }
                    className="h-7 px-1.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    aria-label="Remove edge"
                    disabled={edges.length <= 1}
                    onClick={() => setEdges((prev) => prev.filter((_, i) => i !== idx))}
                    className="cursor-pointer rounded p-1 text-ink-3 hover:text-miss-text disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-md border border-line bg-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-ink">
                Scheduled Failures ({failureEvents.length})
              </h2>
              <Button variant="ghost" size="sm" onClick={addFailureEvent}>
                <Plus className="h-3.5 w-3.5" />
                Add Event
              </Button>
            </div>

            {failureEvents.length === 0 ? (
              <p className="text-xs text-ink-3">No mid-stream outages scheduled.</p>
            ) : (
              <div className="space-y-2">
                {failureEvents.map((ev, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[64px_1fr_76px_auto] items-center gap-1.5 rounded border border-line bg-canvas p-2 text-xs"
                  >
                    <TextInput
                      type="number"
                      min={0}
                      value={ev.atRequestIndex}
                      title="At request index"
                      onChange={(e) =>
                        setFailureEvents((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, atRequestIndex: Number(e.target.value) || 0 } : row
                          )
                        )
                      }
                      className="h-7 px-1.5 font-mono text-[11px]"
                    />
                    <SelectInput
                      value={ev.edgeId}
                      onChange={(e) =>
                        setFailureEvents((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, edgeId: e.target.value } : row))
                        )
                      }
                      className="h-7 px-1.5 font-mono text-[11px]"
                    >
                      {edges.map((edge) => (
                        <option key={edge.id} value={edge.id}>
                          {edge.id}
                        </option>
                      ))}
                    </SelectInput>
                    <SelectInput
                      value={ev.newStatus}
                      onChange={(e) =>
                        setFailureEvents((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, newStatus: e.target.value as "healthy" | "down" }
                              : row
                          )
                        )
                      }
                      className="h-7 px-1 text-[11px]"
                    >
                      <option value="down">down</option>
                      <option value="healthy">healthy</option>
                    </SelectInput>
                    <button
                      type="button"
                      aria-label="Remove event"
                      onClick={() => setFailureEvents((prev) => prev.filter((_, i) => i !== idx))}
                      className="cursor-pointer rounded p-1 text-ink-3 hover:text-miss-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>

        {/* Results Workspace */}
        <div className="space-y-4">
          {loading && !result && <LoadingPanel title="Simulating edge routing and cache state..." />}

          {result && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <AssumptionBadge label="Simulation Model" text={result.simulationAssumption} />
                <StatusTag tone="accent">Mode: {result.replicationMode}</StatusTag>
              </div>

              <StatStrip
                items={[
                  {
                    label: "Edge Hit Ratio",
                    value: `${(result.metrics.edgeHitRatio * 100).toFixed(1)}%`,
                    detail: `${result.metrics.edgeHits} hits / ${result.metrics.totalRequests} reqs`,
                    tone: "positive",
                  },
                  {
                    label: "Origin Load Saved",
                    value: `${(result.metrics.originTrafficReduction * 100).toFixed(1)}%`,
                    detail: `${result.metrics.originRequests} origin fetches`,
                    tone: "accent",
                  },
                  {
                    label: "Avg Latency",
                    value: `${result.metrics.avgLatencyMs.toFixed(1)} ms`,
                    detail: `No-edge origin baseline: ${result.metrics.baselineNoEdgeAvgLatencyMs.toFixed(1)} ms`,
                    tone: "positive",
                  },
                  {
                    label: "p50 / p95 Latency",
                    value: `${result.metrics.p50LatencyMs.toFixed(1)} / ${result.metrics.p95LatencyMs.toFixed(1)} ms`,
                    detail: `${result.metrics.crossRegionFailovers} cross-region failovers`,
                  },
                  {
                    label: "Stale Reads",
                    value: result.metrics.staleReads,
                    detail:
                      result.metrics.allEdgeOutages > 0
                        ? `${result.metrics.allEdgeOutages} full-edge outages`
                        : "Version mismatch reads",
                    tone: result.metrics.staleReads > 0 ? "warn" : "default",
                  },
                ]}
              />

              {result.metrics.staleReads > 0 && (
                <VerdictStrip
                  tone="warn"
                  title={`${result.metrics.staleReads} Stale Edge Reads Observed`}
                  detail={`Replication mode "${result.replicationMode}" served stale key versions before invalidation or TTL caught up. Switch to invalidate_on_write to reduce staleness at the cost of extra invalidation churn.`}
                />
              )}

              {/* Live SVG Topology & Per-Edge Metrics Table */}
              <section className="rounded-md border border-line bg-surface">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <div>
                    <h3 className="text-[13px] font-semibold text-ink">
                      Measured Edge-to-Origin Topology
                    </h3>
                    <p className="text-[11px] text-ink-3">
                      Rendered directly from simulated edge states, routed counts, and origin miss traffic.
                    </p>
                  </div>
                </div>

                <div className="grid gap-0 lg:grid-cols-[260px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-line">
                  <div className="p-3">
                    <svg
                      viewBox="0 0 240 210"
                      className="h-52 w-full"
                      role="img"
                      aria-label="Distributed edge and origin topology graph"
                    >
                      {/* Origin Node */}
                      <rect
                        x="65"
                        y="10"
                        width="110"
                        height="38"
                        rx="4"
                        fill="var(--color-canvas)"
                        stroke="var(--color-brand)"
                        strokeWidth="1.2"
                      />
                      <text
                        x="120"
                        y="26"
                        textAnchor="middle"
                        fill="var(--color-ink)"
                        fontSize="10"
                        fontWeight="600"
                      >
                        Origin Tier
                      </text>
                      <text
                        x="120"
                        y="39"
                        textAnchor="middle"
                        fill="var(--color-ink-3)"
                        fontSize="9"
                        fontFamily="var(--font-mono)"
                      >
                        {result.metrics.originRequests} reqs · {originRttInput}ms
                      </text>

                      {result.edges.slice(0, 4).map((edge, idx) => {
                        const total = Math.min(result.edges.length, 4);
                        const colW = 240 / total;
                        const cx = colW * idx + colW / 2;
                        const isDown = edge.finalStatus === "down";
                        const hitPct =
                          edge.routedRequests > 0
                            ? Math.round((edge.hits / edge.routedRequests) * 100)
                            : 0;
                        return (
                          <g key={edge.id}>
                            <line
                              x1="120"
                              y1="48"
                              x2={cx}
                              y2="112"
                              stroke={isDown ? "var(--color-miss-text)" : "var(--color-line-strong)"}
                              strokeWidth="1.2"
                              strokeDasharray={isDown ? "4 3" : undefined}
                            />
                            <rect
                              x={cx - 34}
                              y="112"
                              width="68"
                              height="56"
                              rx="4"
                              fill="var(--color-canvas)"
                              stroke={isDown ? "var(--color-miss-text)" : "var(--color-hit-text)"}
                              strokeWidth="1.2"
                            />
                            <text
                              x={cx}
                              y="128"
                              textAnchor="middle"
                              fill="var(--color-ink)"
                              fontSize="9"
                              fontWeight="600"
                            >
                              {edge.region} PoP
                            </text>
                            <text
                              x={cx}
                              y="141"
                              textAnchor="middle"
                              fill="var(--color-ink-2)"
                              fontSize="8.5"
                              fontFamily="var(--font-mono)"
                            >
                              {hitPct}% hit
                            </text>
                            <text
                              x={cx}
                              y="155"
                              textAnchor="middle"
                              fill={isDown ? "var(--color-miss-text)" : "var(--color-hit-text)"}
                              fontSize="8"
                              fontFamily="var(--font-mono)"
                            >
                              {edge.finalStatus}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="border-b border-line bg-subtle text-[11px] text-ink-3">
                        <tr>
                          <th className="px-3 py-2 font-medium">Edge PoP</th>
                          <th className="px-3 py-2 font-medium">Region</th>
                          <th className="px-3 py-2 font-medium">Final State</th>
                          <th className="px-3 py-2 font-medium">Routed</th>
                          <th className="px-3 py-2 font-medium">Hits / Misses</th>
                          <th className="px-3 py-2 font-medium">Evict / TTL</th>
                          <th className="px-3 py-2 font-medium">Stale</th>
                          <th className="px-3 py-2 font-medium">Avg RTT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {result.edges.map((e) => (
                          <tr key={e.id} className="hover:bg-subtle/60">
                            <td className="px-3 py-2 font-mono font-medium text-ink">{e.id}</td>
                            <td className="px-3 py-2 font-mono text-ink-2">{e.region}</td>
                            <td className="px-3 py-2">
                              <StatusTag tone={e.finalStatus === "healthy" ? "positive" : "danger"}>
                                {e.finalStatus}
                              </StatusTag>
                            </td>
                            <td className="px-3 py-2 font-mono">{e.routedRequests}</td>
                            <td className="px-3 py-2 font-mono">
                              <span className="text-hit-text">{e.hits}</span> /{" "}
                              <span className="text-ink-2">{e.misses}</span>
                            </td>
                            <td className="px-3 py-2 font-mono text-ink-2">
                              {e.evictions} / {e.expirations}
                            </td>
                            <td
                              className={`px-3 py-2 font-mono ${
                                e.staleReads > 0 ? "font-semibold text-warn-text" : "text-ink-3"
                              }`}
                            >
                              {e.staleReads}
                            </td>
                            <td className="px-3 py-2 font-mono">{e.avgLatencyMs.toFixed(1)} ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>

              <div className="grid gap-4 xl:grid-cols-2">
                <ChartPanel
                  title="Edge Hit Ratio vs Origin Traffic (%)"
                  subtitle="Cumulative cache efficiency and origin request offload over sequence ticks."
                >
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={result.timeline}>
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                        <XAxis dataKey="requestIndex" tick={AXIS_TICK_STYLE} />
                        <YAxis domain={[0, 100]} tick={AXIS_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="edgeHitRatioPct"
                          name="Edge Hit Ratio %"
                          stroke={CHART_SERIES_COLORS.hit}
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="originTrafficPct"
                          name="Origin Traffic %"
                          stroke={CHART_SERIES_COLORS.terra}
                          strokeWidth={2}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </ChartPanel>

                <ChartPanel
                  title="Observed Latency vs Direct-Origin Baseline (ms)"
                  subtitle="Response time comparison against running without regional edge caches."
                >
                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={result.timeline}>
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART_SERIES_COLORS.grid} />
                        <XAxis dataKey="requestIndex" tick={AXIS_TICK_STYLE} />
                        <YAxis tick={AXIS_TICK_STYLE} />
                        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="latencyMs"
                          name="With Edge Caches (ms)"
                          stroke={CHART_SERIES_COLORS.brand}
                          strokeWidth={2}
                          dot={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="baselineOriginMs"
                          name="Origin Baseline (ms)"
                          stroke={CHART_SERIES_COLORS.slate}
                          strokeDasharray="4 4"
                          strokeWidth={1.5}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </ChartPanel>
              </div>

              {result.eventsLog.length > 0 && (
                <section className="rounded-md border border-line bg-surface">
                  <div className="border-b border-line px-4 py-2">
                    <h3 className="text-[13px] font-semibold text-ink">Outage & Recovery Event Log</h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="border-b border-line bg-subtle text-[11px] text-ink-3">
                        <tr>
                          <th className="px-3 py-2 font-medium">Request Tick</th>
                          <th className="px-3 py-2 font-medium">Edge PoP</th>
                          <th className="px-3 py-2 font-medium">Transition</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {result.eventsLog.map((ev, i) => (
                          <tr key={i}>
                            <td className="px-3 py-1.5 font-mono text-ink">#{ev.tick}</td>
                            <td className="px-3 py-1.5 font-mono text-ink">{ev.edgeId}</td>
                            <td className="px-3 py-1.5 font-mono text-ink-2">
                              {ev.fromStatus} -&gt;{" "}
                              <span
                                className={
                                  ev.toStatus === "down"
                                    ? "font-semibold text-miss-text"
                                    : "font-semibold text-hit-text"
                                }
                              >
                                {ev.toStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
