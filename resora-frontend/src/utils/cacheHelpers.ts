import type { CSSProperties } from "react";
import type {
  BenchmarkRow,
  PolicyName,
  StepRecord,
  WorkloadType,
} from "../types/resora";

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "var(--cx-tooltip-bg)",
  borderColor: "var(--cx-tooltip-border)",
  borderRadius: "0.75rem",
  color: "var(--cx-tooltip-ink)",
  fontSize: "12px",
  boxShadow: "0 10px 25px rgba(15, 23, 42, 0.12)",
};

export const AXIS_TICK_STYLE = {
  fill: "var(--cx-axis)",
  fontSize: 11.5,
};

export const CHART_SERIES_COLORS = {
  grid: "var(--cx-grid)",
  axis: "var(--cx-axis)",
  brand: "var(--cx-primary)",
  terra: "var(--cx-secondary)",
  hit: "var(--cx-hit)",
  miss: "var(--cx-miss)",
  evict: "var(--cx-evict)",
  slate: "var(--cx-slate-bar)",
} as const;

export interface PolicyMeta {
  id: PolicyName;
  label: string;
  description: string;
  supportsReference: boolean;
  accentBar: string;
  accentText: string;
  accentHex: string;
  optimizedComplexity: string;
  referenceComplexity: string;
  spaceComplexity: string;
  dataStructure: string;
  evictionRule: string;
}

export const POLICIES: PolicyMeta[] = [
  {
    id: "FIFO",
    label: "FIFO",
    description: "First In, First Out",
    supportsReference: true,
    accentBar: "bg-slate-600",
    accentText: "text-ink-2",
    accentHex: "#475569",
    optimizedComplexity: "O(1) avg",
    referenceComplexity: "O(n)",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap + Deque (LinkedList)",
    evictionRule: "Evicts the oldest inserted entry; cache hits do not change queue order.",
  },
  {
    id: "LRU",
    label: "LRU",
    description: "Least Recently Used",
    supportsReference: true,
    accentBar: "bg-brand",
    accentText: "text-brand-text",
    accentHex: "#0f766e",
    optimizedComplexity: "O(1) avg",
    referenceComplexity: "O(n)",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap + Sentinel DoublyLinkedList",
    evictionRule: "Evicts least recently accessed entry; hits promote the key to MRU tail.",
  },
  {
    id: "LFU",
    label: "LFU",
    description: "Least Frequently Used",
    supportsReference: true,
    accentBar: "bg-terra",
    accentText: "text-terra-text",
    accentHex: "#c2410c",
    optimizedComplexity: "O(1) avg",
    referenceComplexity: "O(n)",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap + Frequency Buckets (LinkedHashSet) + minFreq",
    evictionRule: "Evicts lowest-frequency entry; ties broken deterministically by LRU in minFreq bucket.",
  },
  {
    id: "MRU",
    label: "MRU",
    description: "Most Recently Used",
    supportsReference: true,
    accentBar: "bg-amber-600",
    accentText: "text-evict-text",
    accentHex: "#d97706",
    optimizedComplexity: "O(1) avg",
    referenceComplexity: "O(n)",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap + Sentinel DoublyLinkedList",
    evictionRule: "Evicts most recently accessed entry; avoids thrashing on cyclic scans > capacity.",
  },
  {
    id: "RANDOM",
    label: "RANDOM",
    description: "Random Replacement",
    supportsReference: false,
    accentBar: "bg-zinc-500",
    accentText: "text-ink-2",
    accentHex: "#71717a",
    optimizedComplexity: "O(1) avg",
    referenceComplexity: "N/A",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap Index + Swap-Remove ArrayList (Seeded PRNG)",
    evictionRule: "Evicts a uniformly random cached entry using a configurable deterministic seed.",
  },
  {
    id: "TTL",
    label: "TTL",
    description: "TTL + LRU Expiration",
    supportsReference: true,
    accentBar: "bg-emerald-600",
    accentText: "text-hit-text",
    accentHex: "#059669",
    optimizedComplexity: "O(1) amort",
    referenceComplexity: "O(n)",
    spaceComplexity: "O(capacity)",
    dataStructure: "HashMap + DoublyLinkedList (LRU) + LinkedHashMap (Expiry Order)",
    evictionRule: "Expires entries after ttlTicks logical operations; falls back to LRU when full.",
  },
];

export const POLICY_COLORS: Record<PolicyName, string> = {
  FIFO: "#475569",
  LRU: "#0f766e",
  LFU: "#c2410c",
  MRU: "#d97706",
  RANDOM: "#71717a",
  TTL: "#059669",
};

export interface PresetSequence {
  id: string;
  label: string;
  badge: string;
  capacity: number;
  requests: string[];
  note: string;
}

export const PRESET_SEQUENCES: PresetSequence[] = [
  {
    id: "example-split",
    label: "Policy Split",
    badge: "cap=2",
    capacity: 2,
    requests: ["A", "B", "A", "C", "A", "D", "E", "A"],
    note: "FIFO 12.5% (1H), LRU 25.0% (2H), LFU 37.5% (3H).",
  },
  {
    id: "example-frequency",
    label: "Hot Key Retain",
    badge: "cap=2",
    capacity: 2,
    requests: ["A", "A", "A", "B", "C", "D", "A"],
    note: "LFU keeps hot key A (freq 3) alive while FIFO and LRU drop it.",
  },
  {
    id: "cyclic-scan-mru",
    label: "Cyclic Scan (MRU > LRU)",
    badge: "cap=3",
    capacity: 3,
    requests: ["A", "B", "C", "D", "A", "B", "C", "D", "A", "B"],
    note: "On scans slightly larger than capacity, LRU scores 0% while MRU retains early entries.",
  },
  {
    id: "amazon-catalog",
    label: "Catalog SKU Trace",
    badge: "cap=3",
    capacity: 3,
    requests: [
      "ECHO-DOT",
      "FIRE-TV",
      "ECHO-DOT",
      "KINDLE",
      "USB-HUB",
      "ECHO-DOT",
      "AIRTAG",
      "WEBCAM",
      "DOCK",
      "ECHO-DOT",
    ],
    note: "E-commerce product catalog lookup trace: FIFO 10%, LRU 20%, LFU 30%.",
  },
  {
    id: "zero-capacity",
    label: "Zero Capacity",
    badge: "cap=0",
    capacity: 0,
    requests: ["SKU-1", "SKU-1", "SKU-2"],
    note: "Capacity 0 stores nothing: 0% hits and 0 evictions.",
  },
];

export const WORKLOAD_CATALOG: {
  id: WorkloadType;
  label: string;
  shortLabel: string;
  description: string;
  expectedWinner: string;
}[] = [
  {
    id: "zipfian",
    label: "Zipfian (Skewed Popularity)",
    shortLabel: "Zipfian",
    description: "Power-law popularity where a small subset of hot keys receives most requests.",
    expectedWinner: "LFU typically leads",
  },
  {
    id: "recency",
    label: "Recency-Biased (Burst Locality)",
    shortLabel: "Recency-Biased",
    description: "Temporal locality bursts repeating recently accessed keys within a sliding window.",
    expectedWinner: "LRU typically leads",
  },
  {
    id: "uniform",
    label: "Uniform (Random)",
    shortLabel: "Uniform",
    description: "Every key in the universe has equal probability of access.",
    expectedWinner: "Policies perform similarly (~cap/universe)",
  },
  {
    id: "sequential",
    label: "Sequential (Linear Scan)",
    shortLabel: "Sequential",
    description: "Cyclic linear scan P0..P{universe-1} exceeding cache capacity.",
    expectedWinner: "0% hits for FIFO/LRU/LFU when universe > capacity; MRU can retain prefix",
  },
];

export const SUITE_DESCRIPTIONS: Record<string, string> = {
  "e1-cap100": "E1: Full SMALL→STRESS sweep (capacity=100, universe=1000)",
  "e2-cap10": "E2 (Low Capacity): SMALL→LARGE at capacity=10",
  "e2-cap500": "E2 (High Capacity): SMALL→LARGE at capacity=500 (crossover point)",
  "e3-memory": "E3: Retained heap & per-run allocation at capacity=5000",
  "e4-run1": "E4 Run 1: Reproducibility check (seed=42)",
  "e4-run2": "E4 Run 2: Reproducibility check (seed=42)",
  "e5-seed7": "E5: Alternate seed generalization (seed=7)",
  smoke: "Smoke Suite: Quick SMALL validation across all 4 workloads",
};

export function parseStrictInt(raw: string, allowNegative = false): number | null {
  const trimmed = raw.trim();
  const pattern = allowNegative ? /^-?\d+$/ : /^\d+$/;
  if (!pattern.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(value) ? value : null;
}

export function parseRequestsList(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function parseCapacityAndRequests(
  capacityRaw: string,
  sequenceRaw: string,
  options?: { requireStepsLimit?: boolean }
): { capacity: number; requests: string[] } | { error: string } {
  const capacity = parseStrictInt(capacityRaw);
  if (capacity === null || capacity < 0) {
    return { error: "Please enter a non-negative integer capacity (0 or greater)." };
  }
  const requests = parseRequestsList(sequenceRaw);
  if (requests.length === 0) {
    return { error: "Please enter at least one request key (e.g. A, B, C, A)." };
  }
  if (options?.requireStepsLimit && requests.length > 50_000) {
    return {
      error: "Step-by-step traces are capped at 50,000 requests. Disable step trace or shorten the sequence.",
    };
  }
  return { capacity, requests };
}

export interface LfuBucket {
  freq: number;
  keys: string[];
}

export interface DerivedStepInfo {
  step: StepRecord;
  prevState: string[];
  prevLfuFrequencies: Record<string, number>;
  promotedFromIndex: number | null;
  lfuFrequencies: Record<string, number>;
  lfuBuckets: LfuBucket[];
  minFreq: number | null;
  hitsSoFar: number;
  missesSoFar: number;
  evictionsSoFar: number;
  expirationsSoFar: number;
  deletesSoFar: number;
  hitRatioSoFar: number;
}

export function deriveStepsMetadata(
  steps: StepRecord[],
  policy: PolicyName
): DerivedStepInfo[] {
  const freqMap = new Map<string, number>();
  let prevState: string[] = [];
  let prevLfuFrequencies: Record<string, number> = {};
  let hitsSoFar = 0;
  let missesSoFar = 0;
  let evictionsSoFar = 0;
  let expirationsSoFar = 0;
  let deletesSoFar = 0;

  return steps.map((step) => {
    const stateSet = new Set(step.state);
    const op = step.operation || "ACCESS";

    if (op === "DELETE") {
      if (step.hit) deletesSoFar++;
      freqMap.delete(step.key);
    } else if (op === "PUT") {
      if (stateSet.has(step.key)) {
        freqMap.set(step.key, (freqMap.get(step.key) ?? 0) + 1);
      }
    } else {
      if (step.hit) hitsSoFar++;
      else missesSoFar++;

      if (step.hit) {
        freqMap.set(step.key, (freqMap.get(step.key) ?? 0) + 1);
      } else if (op === "ACCESS" && stateSet.has(step.key)) {
        freqMap.set(step.key, 1);
      }
    }

    if (step.evictedKey !== null) {
      evictionsSoFar++;
      freqMap.delete(step.evictedKey);
    }
    if (step.expiredKey !== null) {
      expirationsSoFar++;
      freqMap.delete(step.expiredKey);
    }

    for (const k of Array.from(freqMap.keys())) {
      if (!stateSet.has(k)) freqMap.delete(k);
    }

    let promotedFromIndex: number | null = null;
    if ((policy === "LRU" || policy === "TTL") && step.hit && op !== "DELETE") {
      const idx = prevState.indexOf(step.key);
      if (idx !== -1 && idx < prevState.length - 1) promotedFromIndex = idx;
    }

    const lfuFrequencies: Record<string, number> = {};
    const bucketMap = new Map<number, string[]>();
    let minFreq: number | null = null;

    for (const k of step.state) {
      const f = freqMap.get(k) ?? 1;
      lfuFrequencies[k] = f;
      if (minFreq === null || f < minFreq) minFreq = f;
      const list = bucketMap.get(f);
      if (list) list.push(k);
      else bucketMap.set(f, [k]);
    }

    const lfuBuckets: LfuBucket[] = Array.from(bucketMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([freq, keys]) => ({ freq, keys }));

    const totalGet = hitsSoFar + missesSoFar;
    const info: DerivedStepInfo = {
      step,
      prevState,
      prevLfuFrequencies,
      promotedFromIndex,
      lfuFrequencies,
      lfuBuckets,
      minFreq,
      hitsSoFar,
      missesSoFar,
      evictionsSoFar,
      expirationsSoFar,
      deletesSoFar,
      hitRatioSoFar: totalGet > 0 ? hitsSoFar / totalGet : 0,
    };

    prevState = step.state;
    prevLfuFrequencies = lfuFrequencies;
    return info;
  });
}

export function formatHitRatio(ratio: number, decimals = 2): string {
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatLatencyNs(ns: number): string {
  if (!Number.isFinite(ns)) return "--";
  if (ns < 1_000) return `${ns.toFixed(1)} ns`;
  if (ns < 1_000_000) return `${(ns / 1_000).toFixed(2)} µs`;
  if (ns < 1_000_000_000) return `${(ns / 1_000_000).toFixed(2)} ms`;
  return `${(ns / 1_000_000_000).toFixed(2)} s`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return "--";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatThroughput(opsPerSec: number): string {
  if (!Number.isFinite(opsPerSec)) return "--";
  if (opsPerSec >= 1_000_000) return `${(opsPerSec / 1_000_000).toFixed(2)}M ops/s`;
  if (opsPerSec >= 1_000) return `${(opsPerSec / 1_000).toFixed(1)}K ops/s`;
  return `${Math.round(opsPerSec)} ops/s`;
}

export function shortWorkloadName(workloadLabel: string): string {
  const parenIdx = workloadLabel.indexOf("(");
  return parenIdx > 0 ? workloadLabel.slice(0, parenIdx) : workloadLabel;
}

export interface PairedBenchmarkRow {
  key: string;
  dataset: string;
  workload: string;
  workloadShort: string;
  requests: number;
  capacity: number;
  policy: PolicyName;
  reference?: BenchmarkRow;
  optimized?: BenchmarkRow;
  speedup: number | null;
  memoryRatio: number | null;
}

export function pairBenchmarkRows(rows: BenchmarkRow[]): PairedBenchmarkRow[] {
  const map = new Map<string, PairedBenchmarkRow>();
  for (const row of rows) {
    const key = `${row.dataset}|${row.workload}|${row.capacity}|${row.policy}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        dataset: row.dataset,
        workload: row.workload,
        workloadShort: shortWorkloadName(row.workload),
        requests: row.requests,
        capacity: row.capacity,
        policy: row.policy,
        speedup: null,
        memoryRatio: null,
      };
      map.set(key, entry);
    }
    if (row.implementation === "reference") entry.reference = row;
    else entry.optimized = row;

    if (entry.reference && entry.optimized && entry.optimized.medianNs > 0) {
      entry.speedup = entry.reference.medianNs / entry.optimized.medianNs;
    }
    if (
      entry.reference &&
      entry.optimized &&
      entry.reference.retainedHeapBytes > 0
    ) {
      entry.memoryRatio =
        entry.optimized.retainedHeapBytes / entry.reference.retainedHeapBytes;
    }
  }
  return Array.from(map.values());
}
