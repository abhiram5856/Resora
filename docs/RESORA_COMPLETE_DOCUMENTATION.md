# RESORA — Complete A-to-Z Technical Documentation & Evaluation Prep Guide

> **Allocate intelligently. Cache efficiently. Scale confidently.**
>
> This document is the single complete reference for **RESORA** (`Intelligent Resource Management & Systems Optimization Platform`)—explaining **what** we built, **how** every module works internally, **all** REST APIs and data structures, **every engineering decision and production improvement** we made, **verified benchmark results**, and **viva/evaluation Q&A**.

---

## Table of Contents

1. [Project Snapshot & Live Links](#1-project-snapshot--live-links)
2. [Problem Statement & Honesty Model](#2-problem-statement--honesty-model)
3. [Technology Stack & Repository Structure](#3-technology-stack--repository-structure)
4. [System Architecture & Request Lifecycle](#4-system-architecture--request-lifecycle)
5. [Complete Module-by-Module Deep Dive (A–H)](#5-complete-module-by-module-deep-dive-ah)
   - [Overview Dashboard](#overview-dashboard)
   - [Module A — Resource Allocation Engine](#module-a--resource-allocation-engine)
   - [Module B — Intelligent Cache Engine & Capacity Optimizer](#module-b--intelligent-cache-engine--capacity-optimizer)
   - [Module C — Request Trace Analyzer](#module-c--request-trace-analyzer)
   - [Module D — Load Balancing & Traffic Distribution Lab](#module-d--load-balancing--traffic-distribution-lab)
   - [Module E — Integrated Capacity Planning & Optimization](#module-e--integrated-capacity-planning--optimization)
   - [Module F — Live Redis Integration Lab](#module-f--live-redis-integration-lab)
   - [Module G — Multi-Region Distributed Systems Lab](#module-g--multi-region-distributed-systems-lab)
   - [Module H — Benchmark Studio & JMH Cross-Check](#module-h--benchmark-studio--jmh-cross-check)
6. [Complete REST API Reference](#6-complete-rest-api-reference)
7. [Auth, Database & Multi-User Isolation Design](#7-auth-database--multi-user-isolation-design)
8. [Verified Benchmark Results & Empirical Proofs](#8-verified-benchmark-results--empirical-proofs)
9. [Engineering Decisions & Improvements Made (Git History)](#9-engineering-decisions--improvements-made-git-history)
10. [Security, Reliability & Performance Safeguards](#10-security-reliability--performance-safeguards)
11. [Testing & Live Verification Matrix](#11-testing--live-verification-matrix)
12. [Local Development, Docker & Render Deployment Runbook](#12-local-development-docker--render-deployment-runbook)
13. [Viva & Judge Q&A Preparation Sheet](#13-viva--judge-qa-preparation-sheet)

---

## 1. Project Snapshot & Live Links

| Item | Details |
|---|---|
| **Live Deployed App** | `https://resora-platform.onrender.com` (Single-container Render Docker Web Service) |
| **Live Health Probe** | `https://resora-platform.onrender.com/health` |
| **Interactive OpenAPI Docs** | `https://resora-platform.onrender.com/docs` |
| **GitHub Repository** | `https://github.com/abhiram5856/Resora` (`main` branch, latest commit `2cb554c`) |
| **Presentation Deck** | [`docs/RESORA_Presentation.pdf`](RESORA_Presentation.pdf) (`2.18 MB`, 11 retro-styled slides) & [`docs/RESORA_Presentation.pptx`](RESORA_Presentation.pptx) (`0.40 MB`) |
| **Demo Walkthrough Video** | [`docs/media/resora-demo.mp4`](media/resora-demo.mp4) (`1440x900`, `00:01:40`, `9.22 MB`) |
| **Submission Guide** | [`docs/SUBMISSION_GUIDE.md`](SUBMISSION_GUIDE.md) |
| **Access Model** | **Zero-login by design** — no signup or auth wall; instant 1-click access with per-browser workspace isolation |

---

## 2. Problem Statement & Honesty Model

### Why We Built RESORA
Real-world backend performance problems do not live inside a single isolated algorithm:
1. **Workload Sensitivity:** No single cache eviction policy dominates every traffic pattern. Skewed power-law traffic (`Zipfian`) favors frequency retention (`LFU`), whereas bursty temporal traffic (`RecencyBiased`) causes stale historical frequencies to pollute `LFU` while `LRU` dominates.
2. **Asymptotic Scaling & Fragmentation:** Naive `O(n)` list-scanning caches degrade dramatically as capacity grows (`100` → `500` → `5,000` entries), contiguous RAM allocators fail under external fragmentation even when enough total free memory exists, and stateless round-robin routing saturates smaller backend nodes.
3. **Disconnected Tooling:** Most academic tools show a single toy cache or scheduler in isolation. Production capacity planning couples **trace reuse distance → cache hit ratio → origin miss RPS → load balancing skew → server CPU/RAM utilization → latency & cost**.

### RESORA's Engineering Honesty Model
Every screen explicitly distinguishes what is **measured**, what is **mathematically exact**, and what is **simulated**:

| Execution Tier | Modules | What Is Guaranteed |
|---|---|---|
| **Real Execution & Timing** | Module B (`resora-engine.jar`), Module H (`BenchmarkRunner` & `JMH`) | Real Java 17 `O(n)` vs `O(1)` data structures; step-by-step parity verified by `CorrectnessVerifier` before timing; `ThreadMXBean` cross-checked against OpenJDK JMH `-prof gc`. |
| **Exact Mathematical Computation** | Module C (`FenwickTree` + Mattson curve), `CapacityOptimizer` (Kneedle) | Exact stack distance on uploaded CSV traces (never silently drops bad rows); deterministic perpendicular-chord knee calculation. |
| **Real Infrastructure Integration** | Module F (`redis-server` via async `redis-py`) | Real RESP commands (`GET`, `SET`, `DEL`, `TTL`, `SCAN`, `INFO`, `CONFIG`), real RTT timings, and explicit contrast between Redis sampling and exact Java eviction. |
| **Deterministic Discrete-Event Simulation** | Modules A, D, E, G | Seeded tick simulators with transparent payload-size, RTT, and editable unit-cost assumptions (explicitly **not** cloud provider billing). |

---

## 3. Technology Stack & Repository Structure

### Technology Stack

| Layer | Technologies |
|---|---|
| **Core Engine (`resora-engine/`)** | Java 17+, Maven 3.8+, Gson `2.10.1`, JUnit Jupiter `5.10.2`, Maven Shade Plugin `3.5.1` |
| **JMH Verification (`resora-jmh/`)** | OpenJDK JMH `1.37` (`-prof gc` allocation rate profiling) |
| **Backend API (`resora-backend/`)** | Python `3.10+`, FastAPI (`>=0.110,<1.0`), Uvicorn (`>=0.29,<1.0`), Pydantic v2 (`>=2.6,<3.0`), `python-multipart` (`>=0.0.9,<1.0`), `redis` (`>=5.0,<6.0`), SQLite 3 (WAL mode), `pytest` & `httpx` |
| **Frontend UI (`resora-frontend/`)** | React `19.3.1`, TypeScript `~7.0.2`, Vite `8.4.0`, Tailwind CSS `4.3.5`, Recharts `3.11.3`, Lucide React `1.91.0`, Oxlint `1.94.0` |
| **Container & Cloud (`Dockerfile`, `render.yaml`)** | 3-stage Docker build (`maven:3.9-eclipse-temurin-17` → `node:22-bookworm-slim` → `eclipse-temurin:17-jre-jammy` + Python 3 + `redis-server`), deployed on Render Free Docker Web Service |

### Repository Map

```text
RESORA/
├── Dockerfile                    # 3-stage build: Java 17 + React SPA + FastAPI + Redis
├── .dockerignore                 # Excludes git/venv/node_modules/dist/media from image
├── render.yaml                   # Render Blueprint (healthCheckPath: /health, 512MB tuning)
├── docker-compose.yml            # Local Redis 7 lab container (redis:7-alpine)
├── .env.example                  # Optional local runtime overrides
├── scripts/
│   ├── dev-env.ps1               # Configures JDK 17+ & Maven on Windows PowerShell
│   └── verify-all.ps1            # Runs mvn test + package + pytest + oxlint + vite build
├── docs/
│   ├── RESORA_COMPLETE_DOCUMENTATION.md  # This A-to-Z reference
│   ├── RESORA_Presentation.pdf   # 11-slide retro-styled presentation PDF (2.18 MB)
│   ├── RESORA_Presentation.pptx  # Editable 11-slide retro-styled PPTX (0.40 MB)
│   ├── SUBMISSION_GUIDE.md       # Form fields, uniqueness text & 2:20 video script
│   └── media/resora-demo.mp4     # 1440x900 UI walkthrough video (1:40, 9.22 MB)
├── resora-engine/                # Java 17+ Cache Engine, CapacityOptimizer & Benchmarks
│   ├── results/                  # Precomputed E1–E5 & smoke CSV/JSON suites
│   └── src/main/java/com/resora/
│       ├── cache/                # CachePolicy, BaseCache, optimized/ & reference/
│       ├── simulation/           # SimulationRunner, CapacityOptimizer, MemoryModel
│       ├── workloads/            # Uniform, Zipfian, RecencyBiased, Sequential, Custom
│       ├── benchmarks/           # BenchmarkRunner, CorrectnessVerifier, MemoryMeter, PolicyRegistry
│       └── cli/                  # Main, CommandHandler, Request (stdin/stdout JSON)
├── resora-jmh/                   # OpenJDK JMH 1.37 microbenchmark & GC parity harness
├── resora-backend/               # FastAPI modular monolith + SQLite WAL store
│   └── app/
│       ├── main.py               # App wiring, CORS, GZip, /health, SPA static serving
│       ├── config.py             # Env configuration (JAR, JAVA_OPTS, DB, Redis caps)
│       ├── engines/              # java_bridge, allocator, trace, load_balancer, capacity, redis_lab, distributed
│       ├── routers/              # 8 APIRouter modules (35 REST endpoints)
│       ├── schemas/              # Pydantic v2 camelCase strict models (extra="forbid")
│       └── storage/sqlite_store.py # WAL-enabled, workspace-isolated experiment store
└── resora-frontend/              # React 19 + TypeScript + Recharts dashboard
    └── src/
        ├── App.tsx               # Responsive sidebar shell, theme toggle, /health check
        ├── services/api.ts       # Typed fetch client + X-Resora-Workspace header
        ├── pages/                # 9 pages (Overview + Modules A–H)
        ├── components/           # Cache simulator/compare/optimizer/visualizer & shared UI
        └── utils/                # cacheHelpers.ts & RFC 4180 formula-safe csvExport.ts
```

---

## 4. System Architecture & Request Lifecycle

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  TIER 1: React 19 + TypeScript + Tailwind v4 + Recharts (Single Origin) │
│  • 9 Interactive Views (Overview + Modules A–H)                         │
│  • Anonymous browser ID in localStorage -> X-Resora-Workspace header    │
│  • Served by FastAPI static mount (/ and /assets/*) in production       │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTP / REST (camelCase JSON + GZip)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  TIER 2: FastAPI Modular Monolith (resora-backend)                      │
│  • Pydantic v2 strict validation (extra="forbid", structured 422s)      │
│  • Native Python engines: Allocator (A), Trace (C), LB (D),             │
│    Capacity Planner (E), Distributed Edge (G)                           │
│  • Async Java bridge: asyncio.Semaphore + asyncio.to_thread             │
│  • Embedded SQLite (resora.db, WAL mode, workspace_id partitioned)      │
│  • Async Redis Lab lock: asyncio.Lock serializes config-mutating runs   │
└──────────────────┬───────────────────────────────────┬──────────────────┘
                   │ stdin JSON -> stdout JSON         │ Async RESP (:6379)
                   ▼                                   ▼
┌──────────────────────────────────────┐  ┌───────────────────────────────┐
│  TIER 3A: Java 17+ Engine            │  │  TIER 3B: Live Redis Server   │
│  (resora-engine.jar + JMH 1.37)      │  │  • In-container on Render     │
│  • 6 policies (O(1) + O(n) oracles)  │  │  • docker-compose redis:7     │
│  • CapacityOptimizer (Kneedle)       │  │  • --dir /tmp --save ""       │
│  • Workloads + E1–E5 benchmark data  │  │  • maxmemory 32mb allkeys-lru │
└──────────────────────────────────────┘  └───────────────────────────────┘
```

### How a Request Flows End-to-End
1. **Browser → FastAPI:** `resora-frontend/src/services/api.ts` sends JSON (camelCase) with `X-Resora-Workspace: <uuid>` to same-origin `/api/*` (or Vite proxy in local dev).
2. **Validation:** Pydantic v2 validates bounds, required fields, enums, and forbids unknown keys (`extra="forbid"`). Any error returns structured JSON: `{"ok": false, "error": "...", "details": [...]}` with HTTP `422`.
3. **Execution:**
   - **Cache / Workload / Optimizer / Live Benchmark (`Module B/E/H`):** `java_bridge.call_engine()` acquires an `asyncio.Semaphore` and runs `java $RESORA_JAVA_OPTS -jar resora-engine.jar` inside `asyncio.to_thread`, writing one JSON request on `stdin` and parsing one JSON response from `stdout`.
   - **Allocator / Trace / LB / Distributed (`Modules A/C/D/G`):** Executed in pure Python with deterministic seeds and returned immediately.
   - **Redis Lab (`Module F`):** Uses `redis.asyncio` over TCP (`RESORA_REDIS_URL`). Eviction/comparison experiments acquire `_redis_lab_lock`, run, clean up `resora:exp:*` / `resora:cmp:*` keys, and restore original `maxmemory` settings in a `finally` block.
   - **History (`Overview`):** Persisted to `experiment_runs` in SQLite filtered strictly by `workspace_id`.
4. **Compression & Response:** `GZipMiddleware` compresses responses ≥ 1,000 bytes before sending back to the browser.

---

## 5. Complete Module-by-Module Deep Dive (A–H)

### Overview Dashboard
- File: `resora-frontend/src/pages/OverviewPage.tsx`
- Displays clickable interactive architecture pipeline, live health badge, saved benchmark KPIs (`e1-cap100`), quick live policy comparison presets (`Policy Split`, `Hot Key Retain`, `Cyclic Scan`), Ref vs Opt latency chart, and the **workspace-scoped Experiment Run Log** with CSV download and per-run delete / Clear Log.

---

### Module A — Resource Allocation Engine
- Backend: `resora-backend/app/engines/allocator/` (`cpu_scheduler.py`, `memory_allocator.py`, `workload_allocator.py`)
- Frontend: `resora-frontend/src/pages/ResourceAllocatorPage.tsx`
- Strictly separates three OS/cluster allocation domains instead of conflating them:

1. **CPU Process Scheduling (`cpu_scheduler.py`)**
   - **Algorithms:** `FCFS`, `SJF` (shortest remaining burst), `PRIORITY` (with optional starvation aging: `effective = priority + (t - ready_since) // aging_interval`), and `ROUND_ROBIN` (configurable time quantum).
   - **Outputs:** Multi-core Gantt timeline segments, tick-by-tick decision audit log (`DISPATCH`, `PREEMPT`, `COMPLETE`), context switch count, avg wait/turnaround/response time, CPU utilization, and **Jain's Fairness Index**:
     $$J(x_1, \dots, x_n) = \frac{(\sum_{i=1}^{n} x_i)^2}{n \sum_{i=1}^{n} x_i^2}$$

2. **Contiguous Memory Allocation (`memory_allocator.py`)**
   - **Algorithms:** `FIRST_FIT` (lowest-address sufficient hole) vs `BEST_FIT` (tightest-fit hole minimizing leftover slack).
   - **Mechanics:** Releases expired blocks every tick and **immediately coalesces adjacent free holes** (`_coalesce()` merges sorted intervals where `prev_start + prev_size == start`).
   - **Metrics:** Tracks memory snapshots, free-hole count, and **External Fragmentation**:
     $$\text{ExtFrag} = 1 - \frac{\text{largestFreeBlock}}{\text{totalFreeMemory}}$$
   - Distinguishes rejection causes explicitly: `external_fragmentation` vs `insufficient_memory`.
   - *Verified proof:* On 300 MB contiguous RAM, `FIRST_FIT` rejects a 90 MB block despite 160 MB total free due to fragmentation, while `BEST_FIT` achieves 100% allocation success.

3. **Multi-Resource Cluster Allocation (`workload_allocator.py`)**
   - **2D Admission Gate:** Jointly checks `(cpuDemand <= freeCpu)` and `(memoryDemand <= freeRamMb)`.
   - **Algorithms:** `FCFS` (demonstrates head-of-line blocking), `PRIORITY`, and `WEIGHTED_FAIR` (orders waiting jobs by wait-adjusted weighted share `-((t - arrival + 1) * weight)`).
   - Flags oversized `unschedulable` workloads up front, plus contention ticks and under/over-utilized ticks.

---

### Module B — Intelligent Cache Engine & Capacity Optimizer
- Engine: `resora-engine/src/main/java/com/resora/cache/` + `simulation/`
- Frontend: `CacheEnginePage.tsx`, `CacheSimulatorPanel.tsx`, `CacheComparePanel.tsx`, `CapacityOptimizerPanel.tsx`, `WorkloadLabPanel.tsx`, `PolicyStateVisualizer.tsx`

#### 6 Cache Replacement Policies (O(n) Reference vs O(1) Optimized)

| Policy | Reference (`O(n)`) | Optimized (`O(1)`) | Optimized Java Structures | Eviction Rule (`state[0]` = next victim) |
|---|---|---|---|---|
| **FIFO** | `FifoReference` (`LinkedList`) | `FifoOptimized` | `HashMap<String,Integer>` + `Deque<String>` (`LinkedList`) | Oldest inserted key evicted; hits leave queue order unchanged. |
| **LRU** | `LruReference` (`LinkedList`) | `LruOptimized` | `HashMap<String,Node>` + sentinel `DoublyLinkedList` | Least recently accessed head evicted; hits promote node to tail. |
| **MRU** | `MruReference` (`LinkedList`) | `MruOptimized` | `HashMap<String,Node>` + sentinel `DoublyLinkedList` | Most recently accessed tail evicted (helps bounded cyclic scans). |
| **LFU** | `LfuReference` (`LinkedList`) | `LfuOptimized` | `HashMap<String,Entry>` + `Map<Integer,LinkedHashSet<String>>` + `minFreq` | Lowest frequency evicted; deterministic **LRU tie-break** inside `minFreq` bucket. |
| **TTL** | `TtlReference` (`LinkedList`) | `TtlOptimized` | `HashMap<String,Node>` + `DoublyLinkedList` (LRU) + insertion-ordered `LinkedHashMap` (expiry ticks) | Amortized O(1) monotonic tick purge of expired entries, then LRU fallback if full. |
| **RANDOM** | *(Opt only — non-oracle)* | `RandomOptimized` | `HashMap<String,Integer>` index + parallel swap-with-last `ArrayList`s | Deterministic seeded `rng.nextInt(capacity)` with O(1) swap-with-last deletion. |

#### Key Capabilities in Module B
- **Full Cache Lifecycle:** Supports `ACCESS` (cache-aside `get`→`put` on miss), explicit `GET`, `PUT`, `DELETE`, and `RESET`.
- **Victim-First State Ordering:** `getCacheState()` always places the next eviction victim at index `0`, powering the `Before → After` slot visualizer and keyboard (`←`/`→`) playback.
- **Note on `FifoOptimized.delete()`:** Explicit `DELETE` calls `queue.remove(key)` (`O(n)`), while hot-path `get` and `put` remain `O(1)` avg.
- **Sentinel `DoublyLinkedList`:** Dummy `head` and `tail` nodes eliminate null-pointer edge cases on empty/single-element inserts and unlinks.
- **Differential Correctness Oracle (`CorrectnessVerifier.java`):** Runs both `reference` and `optimized` implementations step by step and throws `IllegalStateException` on any mismatch in `hit/miss`, `lastEvictedKey`, `lastExpiredKey`, `getCacheState()`, or final `CacheStats`—**before any benchmark timing is recorded**.
- **Transparent `MemoryModel.java`:** Computes interactive analytical footprints with explicit 64-bit compressed-OOP assumptions:
  - Fixed container header: `96 B` + `activeEntries × (payloadBytes + structuralOverhead)`
  - Structural overhead/entry (optimized): `RANDOM 48 B`, `FIFO 56 B`, `LRU/MRU 64 B`, `TTL 88 B`, `LFU 96 B` (clearly labeled *"Not a live JVM GC measurement"*).
- **Synthetic Workload Generators (`workloads/`):** Deterministic seeded `uniform`, `zipfian` ($\propto 1/k^{\text{skew}}$), `recency` (repeats from last `window` keys with probability `repeatProbability`), and `sequential` scans up to `1,000,000` requests (step-trace recording capped at `50,000` to prevent OOM).
- **Kneedle `CapacityOptimizer.java`:**
  - Evaluates identical request sequences across a sorted capacity grid (up to 30 capacities) and selected policies.
  - Computes `marginalHitGainPerSlot = (hr_i - hr_{i-1}) / (cap_i - cap_{i-1})`.
  - Supports 4 optimization objectives: `balanced_knee`, `target_hit_ratio`, `memory_budget`, `max_hit_ratio`.
  - **Kneedle Knee Detection:** Normalizes `(capacity, hitRatio)` to `[0, 1]²` and selects the point maximizing perpendicular distance to the chord connecting the first and last points.
  - *Verified live output (5,000 Zipfian requests, 500 SKUs, caps `[5..400]`):* recommends **`LFU` @ `100` slots (`70.54%` hit ratio, `22.5 KB` est.)** vs `89.98%` peak at `400` slots (`87.6 KB`).

---

### Module C — Request Trace Analyzer
- Backend: `resora-backend/app/engines/trace/` (`csv_validator.py`, `reuse_distance.py`, `analyzer.py`)
- Frontend: `resora-frontend/src/pages/TraceAnalyzerPage.tsx`
- **Strict CSV Validator:** Accepts up to `10 MB` / `250,000` rows with required columns `timestamp,key` and optional `size_bytes,operation,client_id`. Supports ISO-8601 timestamps and numeric epochs (auto-converting ms `>= 1e12` to seconds). **Never silently drops malformed rows**—returns up to 100 line-level diagnostics with categories and requires explicit opt-in (`allowInvalidRows=true`) to analyze valid rows alongside warnings.
- **Exact `O(N log N)` Reuse Distance (`FenwickTree`):**
  - Uses a 1-indexed Binary Indexed Tree storing `1` at each key's most recent access index.
  - On re-access at index `i` (with previous access at `prev`):
    $$\text{reuseDistance} = \text{BIT.query}(i - 1) - \text{BIT.query}(prev)$$
    Then performs `BIT.add(prev, -1)`, `BIT.add(i, +1)`, and updates `last_seen[key] = i`.
  - Total time: **`O(N log N)`** vs naive `O(N²)` stack scan.
- **Exact Mattson LRU Hit-Ratio Curve:** By Mattson's Stack Theorem, under unit-sized LRU of capacity `C`, a request hits iff `reuseDistance < C`. Produces exact hit ratios for `C = [5, 10, 25, 50, 100, 250, 500]` in one pass (verified against real Java `LruOptimized` in `test_mattson_lru_curve_matches_real_java_lru`).
- **Auto-Classifier & 1-Click Replay:** Classifies traces as `Skewed / Zipfian-Like`, `Recency / Bursty Locality`, `Sequential / Scan-Heavy`, or `Uniform / Mixed Moderate Locality`, recommends a cache policy, and replays up to `50,000` keys directly into Module B (`Compare` or `Capacity Optimizer`).

---

### Module D — Load Balancing & Traffic Distribution Lab
- Backend: `resora-backend/app/engines/load_balancer/` (`simulator.py`, `explainer.py`)
- Frontend: `resora-frontend/src/pages/LoadBalancerPage.tsx`
- **6 Routing Algorithms:**
  1. `ROUND_ROBIN` — cyclic cursor over healthy servers.
  2. `WEIGHTED_ROUND_ROBIN` — Nginx-style **smooth** deficit-counter weighting (`current += weight`, pick max, `chosen -= total_weight`).
  3. `LEAST_CONNECTIONS` — picks non-saturated healthy node with minimum active in-flight connections.
  4. `RANDOM` — deterministic seeded uniform pick across healthy nodes.
  5. `LEAST_RESPONSE_TIME` — picks node minimizing `ewma_latency_ms * (1 + active / capacity)`.
  6. `IP_HASH` — deterministic `SHA-256(client_ip) % len(healthy)` client affinity.
- **Fair A/B Comparison:** `compare_load_balancers()` generates one deterministic seeded request stream (`build_request_stream`) and replays both algorithms against the exact same server capacities, jitter, and mid-stream failure/recovery schedule.
- **Failure Handling:** Scheduled `down` events immediately drop in-flight connections on that node, record them as `failed`, and reroute subsequent traffic to healthy peers.
- **Auto-Verdict (`explainer.py`):** Declares the winner by fewest dropped requests → lowest average simulated latency → lowest imbalance CV%, alongside *When Best / When Poor* playbook cards.

---

### Module E — Integrated Capacity Planning & Optimization
- Backend: `resora-backend/app/engines/capacity/planner.py`
- Frontend: `resora-frontend/src/pages/CapacityPlannerPage.tsx`
- **Full-Stack Coupled Pipeline:**
  1. Runs a **real Java engine** workload + cache simulation (`call_engine`) to measure actual `hitRatio` for the chosen policy and slot count.
  2. Feeds `originMissRps = incomingRps * (1 - hitRatio)` into the backend tier.
  3. Applies Load Balancer hot-node skew factor (`ROUND_ROBIN/WRR 1.0`, `LC/LRT 1.02`, `RANDOM 1.15`, `IP_HASH 1.35`).
  4. Computes per-node CPU & RAM utilization across **10 demand periods** for **7 stress scenarios**:
     - `normal_traffic`, `traffic_spike` (`3.5x`), `gradual_growth` (`1.0x→2.5x`), `resource_shortage` (`55%` capacity), `high_memory_demand` (`3.5x` RAM/req), `uneven_distribution` (`68%` hot node), `sudden_server_failure`.
  5. Computes queue latency penalty above 70% utilization, effective latency (`hitRatio * hitLat + (1 - hitRatio) * backendLat`), CPU vs RAM bottleneck diagnosis, and editable hourly unit-cost sensitivity (explicitly labeled **not** cloud provider billing).

---

### Module F — Live Redis Integration Lab
- Backend: `resora-backend/app/engines/redis_lab/` (`client.py`, `experiments.py`)
- Frontend: `resora-frontend/src/pages/RedisLabPage.tsx`
- **Real Async RESP Client:** `GET`, `SET` (with optional TTL), `DEL`, bounded cursor `SCAN` (capped at 200 keys), `INFO` (`server`, `memory`, `stats`), and `CONFIG GET/SET` (`maxmemory`, `maxmemory-policy`, `maxmemory-samples`).
- **7 Guided Experiments:** `cache_aside`, `ttl_expiration`, `cache_invalidation`, `hot_key` (inspects `OBJECT FREQ` when using `allkeys-lfu`), `cache_miss`, `eviction` (`32 × 32 KB` entries against tight `+512 KB` headroom), and `memory_constraints`.
- **Redis vs Java Engine Side-by-Side (`/api/redis/compare-java`):** Runs the same key sequence through `resora-engine.jar` and live Redis (with tight byte budget `capacity × 20 KB`), reporting network RTT vs in-process JVM ns/op and explicitly explaining why Redis's **sampled 24-bit LRU clock / 8-bit logarithmic Morris LFU counter** (`maxmemory-samples=5`) differs from exact O(1) linked lists.

---

### Module G — Multi-Region Distributed Systems Lab
- Backend: `resora-backend/app/engines/distributed/simulator.py`
- Frontend: `resora-frontend/src/pages/DistributedLabPage.tsx`
- Models regional **Edge PoPs** (each an `OrderedDict` LRU+TTL cache with versioned entries `(version, expires_at_tick)`) backed by an authoritative **Origin** tier.
- **3 Consistency Modes:**
  1. `none` — isolated edge caches (writes update only home PoP; peer PoPs serve stale versions until TTL expires).
  2. `invalidate_on_write` — enqueues async `INVALIDATE` messages to peer PoPs arriving after `replicationLagTicks`.
  3. `async_replicate` — enqueues async versioned `REPLICATE` writes to peer PoPs after `replicationLagTicks`.
- **Failover & Telemetry:** Mid-stream PoP outages clear the failed PoP's cache and route requests to healthy peers with a `+28 ms` cross-region RTT penalty (or direct-origin fallback `+45 ms` if all PoPs are down). Tracks edge hit ratio, origin offload %, stale read count, cross-region failovers, and baseline vs cached latency curves.

---

### Module H — Benchmark Studio & JMH Cross-Check
- Engine: `resora-engine/src/main/java/com/resora/benchmarks/` + `resora-jmh/`
- Frontend: `resora-frontend/src/pages/BenchmarkStudioPage.tsx`
- **Saved Benchmark Suites (`resora-engine/results/`):** `e1-cap100`, `e2-cap10`, `e2-cap500`, `e3-memory`, `e4-run1`, `e4-run2`, `e5-seed7`, `smoke`.
- **Live Benchmarks (`POST /api/cache/benchmark`):** Restricted to `SMALL` (`1,000`) and `MEDIUM` (`10,000`) datasets with `180s` timeout so interactive requests stay responsive.
- **Methodology:** `CorrectnessVerifier` runs before timing; `warmupRuns` primes JIT compilation; `measuredRuns` records median, mean, min, max, stdDev, **CV%**, `avgLatencyNs`, and `throughputOpsPerSec`; `MemoryMeter` tracks retained heap via settled GC sampling and per-run allocations via `com.sun.management.ThreadMXBean`.
- **UI Features:** Latency vs **Speedup (x)** chart switcher, retained heap chart, full 22-column measurement table, implementation filter (`All` / `Optimized` / `Reference`), and formula-safe CSV export.

---

## 6. Complete REST API Reference

All payloads use **camelCase**. Every error response returns `{"ok": false, "error": "..."}`.

| Group | Method | Endpoint | Purpose |
|---|---|---|---|
| **System** | `GET` | `/health` | Probes `resora-engine.jar`, Java 17+, SQLite, and module readiness (`200` / `503`) |
| **System** | `GET` | `/docs` | Interactive Swagger / OpenAPI UI |
| **System** | `GET` | `/{full_path}` | Serves React SPA (`dist/index.html` fallback; `/api/*` misses return `404`) |
| **Module A** | `POST` | `/api/allocator/cpu/simulate` · `/compare` | Single or multi-algorithm CPU scheduling simulation |
| **Module A** | `POST` | `/api/allocator/memory/simulate` · `/compare` | Contiguous RAM (`FIRST_FIT` vs `BEST_FIT`) with coalescing |
| **Module A** | `POST` | `/api/allocator/cluster/simulate` · `/compare` | 2D CPU+RAM cluster admission (`FCFS`, `PRIORITY`, `WEIGHTED_FAIR`) |
| **Module B** | `POST` | `/api/cache/simulate` | Single cache policy simulation (`requests` or explicit `operations`) |
| **Module B** | `POST` | `/api/cache/compare` | Side-by-side comparison across selected policies |
| **Module B** | `POST` | `/api/cache/workload` | Deterministic synthetic workload generator (up to `1,000,000` reqs) |
| **Module B** | `POST` | `/api/cache/simulate-workload` | Generates workload + compares policies (`includeSteps: false`) |
| **Module B** | `POST` | `/api/cache/optimize-capacity` | Runs Java `CapacityOptimizer` Kneedle sweep |
| **Module H** | `POST` | `/api/cache/benchmark` | Runs live `SMALL`/`MEDIUM` JVM benchmark (`180s` timeout) |
| **Module H** | `GET` | `/api/cache/benchmarks/suites` | Lists saved `E1–E5` suite names |
| **Module H** | `GET` | `/api/cache/benchmarks/saved?suite=...` | Loads saved suite JSON (regex + parent-path traversal guard) |
| **Module C** | `GET` | `/api/traces/samples?kind=...` | Returns sample CSV (`zipf_burst`, `sequential_scan`, `malformed_demo`) |
| **Module C** | `POST` | `/api/traces/analyze-csv` | Strict CSV text validation + Fenwick reuse distance + Mattson curve |
| **Module C** | `POST` | `/api/traces/analyze-file` | Multipart CSV file upload (max `10 MB`, UTF-8 enforced) |
| **Module D** | `POST` | `/api/lb/simulate` · `/compare` | Single or identical-stream A/B load balancer simulation |
| **Module E** | `GET` | `/api/capacity/scenarios` | Lists the 7 stress scenario profiles |
| **Module E** | `POST` | `/api/capacity/plan` | Coupled Workload → Java Cache → LB → Compute sizing plan |
| **Module F** | `GET` | `/api/redis/health` | Ping RTT, Redis version, memory, stats, config, approximation notes |
| **Module F** | `GET` | `/api/redis/keys?pattern=*&limit=100` | Bounded cursor `SCAN` (max 200 keys) + pipelined `TTL`/`TYPE` |
| **Module F** | `GET/POST/DELETE` | `/api/redis/key` | Live `GET`(+`TTL`), `SET`(optional TTL), `DEL` |
| **Module F** | `POST` | `/api/redis/config` | Safe `CONFIG SET` (capped by `RESORA_REDIS_MAX_MB`) |
| **Module F** | `POST` | `/api/redis/experiment` | Runs 1 of 7 guided Redis experiments (locked via `asyncio.Lock`) |
| **Module F** | `POST` | `/api/redis/compare-java` | Identical-stream Redis vs Java Engine comparison |
| **Module G** | `POST` | `/api/distributed/simulate` | Multi-region Edge PoP + Origin consistency & failover simulation |
| **History** | `GET/POST/DELETE` | `/api/history` | List, save, or clear workspace-scoped experiment runs |
| **History** | `GET/DELETE` | `/api/history/{run_id}` | Fetch or delete one run (enforces `workspace_id` match; `404` otherwise) |
| **History** | `GET` | `/api/history/export.csv` | Downloads workspace-scoped run log as CSV (`?workspace=...`) |

**HTTP Status Mapping:** `200` OK · `400` engine/validation rejection (e.g. step cap > 50k, `RANDOM` + `reference`, traversal attempt) · `404` missing suite/run/API route · `422` Pydantic schema failure · `500` unexpected engine/JSON error · `503` missing JAR/Java 17+/offline Redis · `504` Java subprocess timeout.

---

## 7. Auth, Database & Multi-User Isolation Design

### Why No Login / Signup / Auth DB (Intentional)
- Evaluators and judges should click the deployed link and immediately use all 8 modules with zero registration friction.
- No passwords, JWTs, OAuth flows, or external user/credentials databases are needed—removing unnecessary attack surface and failure modes.

### How Multiple Concurrent Users Stay Isolated
1. **Anonymous Browser Workspace ID (`resora-frontend/src/services/api.ts`):**
   - First visit generates a UUID via `crypto.randomUUID()` and persists it in `window.localStorage["resora-workspace-id"]`.
   - Every API call sends header `X-Resora-Workspace: <uuid>`; CSV export links append `?workspace=<uuid>`.
2. **Partitioned Embedded SQLite (`resora-backend/app/storage/sqlite_store.py`):**
   - Single table `experiment_runs` with `workspace_id TEXT NOT NULL DEFAULT 'default'` and index `idx_experiment_runs_workspace (workspace_id, id DESC)`.
   - Configured with `PRAGMA journal_mode=WAL`, `PRAGMA synchronous=NORMAL`, `PRAGMA busy_timeout=5000`, and `timeout=10.0` for safe concurrent reads/writes.
   - Schema auto-migrates existing databases seamlessly via `PRAGMA table_info` + `ALTER TABLE`.
   - User A clicking **Clear Log** or requesting User B's `run_id` can **never** view or delete User B's runs (`404` enforced).
3. **Stateless Compute & Serialized Redis Lab:**
   - Modules A–E, G, and H execute statelessly per request.
   - Module F serializes `run_redis_experiment` and `compare_redis_vs_java` with an `asyncio.Lock` so concurrent users never corrupt each other's temporary `maxmemory` caps. *(Manual key-value writes in Redis Lab share the live Redis instance by design.)*
4. **Render Free-Tier Persistence Trade-Off:**
   - `/tmp/resora.db` survives requests and refreshes in the live container, and resets if Render Free sleeps/redeploys. All 8 modules and precomputed `E1–E5` suites remain intact inside the container image. (If permanent cross-restart history is ever needed, attach a Render Disk or swap `SqliteStore` to PostgreSQL via `DATABASE_URL`.)

---

## 8. Verified Benchmark Results & Empirical Proofs

Environment: OpenJDK 25.0.1 (64-bit Server VM), Windows 11 amd64, 12 cores, `-Xms1g -Xmx1g`, G1 GC. Verified step-by-step by `CorrectnessVerifier` before timing.

### E1 — Policy Hit-Ratio & Speedup (`STRESS`: 500,000 reqs, `cap=100`, `universe=1,000`)

| Workload | Policy | Ref Median | Opt Median | Speedup | Hit Ratio | Retained Heap (Ref → Opt) |
|---|---|---:|---:|---:|---:|---:|
| **Zipfian** (`skew=1.0`) | FIFO | 297.76 ms | 16.44 ms | **18.1x** | 52.03% | 4.9 KB → 6.8 KB |
| **Zipfian** (`skew=1.0`) | LRU | 405.54 ms | 22.06 ms | **18.4x** | 57.61% | 4.9 KB → 7.6 KB |
| **Zipfian** (`skew=1.0`) | LFU | 160.67 ms | 32.33 ms | **5.0x** | **64.40%** | 5.7 KB → 22.1 KB |
| **RecencyBiased** (`p=0.7, w=10`) | FIFO | 253.08 ms | 15.66 ms | **16.2x** | 72.99% | 4.9 KB → 6.8 KB |
| **RecencyBiased** (`p=0.7, w=10`) | LRU | 315.30 ms | 22.61 ms | **13.9x** | **73.05%** | 4.9 KB → 7.6 KB |
| **RecencyBiased** (`p=0.7, w=10`) | LFU | 465.34 ms | 46.46 ms | **10.0x** | 28.37% | 5.7 KB → 19.9 KB |
| **Sequential** (`universe=1000`) | LRU | 331.87 ms | 13.83 ms | **24.0x** | 0.00% | 4.9 KB → 7.6 KB |

> **Key Proof #1 (Policy Trade-Off):** `LFU` beats `LRU` by **+6.79 pp** on skewed Zipfian traffic (`64.40%` vs `57.61%`), whereas `LRU` crushes `LFU` by **+44.68 pp** on Recency-Biased bursts (`73.05%` vs `28.37%`) because stale frequency counts trap old keys inside `LFU`.

### E2 & E3 — Asymptotic Scaling & Space-Time Trade-Off (`Uniform`)

| Suite / Capacity | Policy | Ref Median | Opt Median | Speedup | Retained Heap (Ref → Opt) |
|---|---|---:|---:|---:|---:|
| **E2 `LARGE`** (`100k`, `cap=500`) | FIFO | 227.68 ms | 5.63 ms | **40.4x** | 24.1 KB → 32.2 KB |
| **E2 `LARGE`** (`100k`, `cap=500`) | LRU | 451.95 ms | 6.33 ms | **71.4x** | 24.1 KB → 36.3 KB |
| **E2 `LARGE`** (`100k`, `cap=500`) | LFU | 591.09 ms | 10.31 ms | **57.3x** | 28.1 KB → 43.8 KB |
| **E3 `MEDIUM`** (`10k`, `cap=5,000`) | FIFO | 249.25 ms | 0.626 ms | **397.9x** | 240.1 KB → 312.9 KB (**1.30x**) |
| **E3 `MEDIUM`** (`10k`, `cap=5,000`) | LRU | 408.61 ms | 0.651 ms | **627.2x** | 240.1 KB → 353.0 KB (**1.47x**) |
| **E3 `MEDIUM`** (`10k`, `cap=5,000`) | LFU | 307.79 ms | 0.917 ms | **335.6x** | 280.1 KB → 353.7 KB (**1.26x**) |
| **E3 `MEDIUM`** (`10k`, `cap=5,000`, `Sequential`) | LRU | 448.89 ms | 0.610 ms | **736.0x** | 240.1 KB → 353.0 KB |

> **Key Proof #2 (Space-Time Trade-Off):** HashMap + doubly-linked pointer overhead adds **1.26x–1.47x** retained heap at `cap=5,000` in exchange for **335x–736x** faster execution.

### OpenJDK JMH 1.37 `-prof gc` Allocation Cross-Check (`MEDIUM`, `Zipfian`, `cap=100`)

| Policy | Impl | JMH Latency (ns/op) | JMH `gc.alloc.rate.norm` | `ThreadMXBean` Alloc/op | Delta |
|---|---|---:|---:|---:|---:|
| FIFO | optimized | 39.4 ± 10.2 | 27.21 B/op | 27.20 B/op | **0.01 B/op** |
| LRU | optimized | 40.2 ± 12.3 | 27.39 B/op | 27.38 B/op | **0.01 B/op** |
| LFU | optimized | 73.9 ± 18.0 | 111.21 B/op | 111.20 B/op | **0.01 B/op** |
| FIFO | reference | 719.7 ± 108.0 | 23.33 B/op | 23.32 B/op | **0.01 B/op** |
| LFU | reference | 590.5 ± 132.8 | 20.80 B/op | 20.79 B/op | **0.01 B/op** |

*(Note: `LRU reference` JMH JSON was recorded on the earlier node layout (`34.28 B/op`) vs `E1` `66.27 B/op`.)*

---

## 9. Engineering Decisions & Improvements Made (Git History)

Every major improvement added on top of the base platform is tracked cleanly in Git (`abhiram5856/Resora`):

| Commit | Summary | Why It Matters |
|---|---|---|
| `3a3696f` | Initial full-stack RESORA platform (`Modules A–H`, Java 17 engine, FastAPI, React 19, JMH, demo video) | End-to-end 8-module systems workbench with 160 tracked files. |
| `ea8a2eb` | **Single-container Docker + Render Blueprint + multi-user hardening** (`Dockerfile`, `.dockerignore`, `render.yaml`, SPA serving in `main.py`, `GZipMiddleware`, `SQLite WAL`, `RESORA_JAVA_OPTS`, `RESORA_REDIS_MAX_MB`, `asyncio.Lock` around Redis experiments) | Bundles Java 17 + React SPA + FastAPI + Redis into one deployable HTTPS URL; prevents JVM OOM, SQLite locks, and concurrent Redis config collisions. |
| `01041bc` | **Per-browser workspace isolation** (`X-Resora-Workspace` header, `workspace_id` column + index + auto-migration in `sqlite_store.py`, `?workspace=` CSV export, `test_history_workspace_isolation`) | Allows multiple evaluators/users to run and clear history simultaneously without login walls and without overwriting each other's logs. |
| `7d9ded3` | **Retro-styled 11-slide presentation & updated submission docs** (`RESORA_Presentation.pdf/.pptx`, `SUBMISSION_GUIDE.md`) | CRT terminal + vintage cream manual aesthetic, hatched Matplotlib charts, explicit zero-login/no-auth-DB explanation on Slides 1, 3, 10, 11. |
| `2cb554c` | **Pre-flight deployment breakage fixes** (added `python-multipart` to `requirements.txt`, `--dir /tmp --save ""` on Redis startup, lowered `RESORA_MAX_CONCURRENT` to `"1"` for Render 512 MB RAM) | Caught and fixed startup crash on `UploadFile` endpoint, read-only RDB snapshot risk, and potential 512 MB OOM under parallel JVM calls. |

---

## 10. Security, Reliability & Performance Safeguards

- **Input Validation:** Pydantic v2 `extra="forbid"` schemas across every module; strict integer/float bounds; `422` field-level error summaries.
- **Resource & OOM Caps:** `MAX_REQUESTS = 1,000,000`, `MAX_STEP_REQUESTS = 50,000`, `MAX_CSV_BYTES = 10 MB`, `MAX_CSV_ROWS = 250,000`, `RESORA_JAVA_OPTS="-Xms32m -Xmx160m -XX:+UseSerialGC"`, `RESORA_MAX_CONCURRENT=1` (Render free tier), Redis `maxmemory 32mb` + `RESORA_REDIS_MAX_MB=48`.
- **Path Traversal Protection:** Saved benchmark suites checked with regex `^[A-Za-z0-9_-]{1,64}$` AND `RESULTS_DIR.resolve() in path.parents`; SPA static serving checks `candidate.is_relative_to(_dist_dir)`.
- **CSV Formula Injection Protection (`csvExport.ts`):** Client-side RFC 4180 exporter prefixes cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` before quoting.
- **Graceful Degradation:** If Redis is unreachable externally, `/health` stays `200` and `/api/redis/health` returns `connected: false` with setup hints.
- **Compression:** `GZipMiddleware(minimum_size=1000)` shrinks the `914 KB` JS bundle (to `~247 KB` gzipped) and large JSON traces.
- **Timeout Isolation:** Separate timeouts for fast simulations (`30s`), workloads/optimizer (`90s`), and live benchmarks (`180s`).

---

## 11. Testing & Live Verification Matrix

### Local Automated Suite (`./scripts/verify-all.ps1`)
| Layer | Command | Result | Key Coverage |
|---|---|---|---|
| **Java Engine** | `mvn test` | **28 / 28 passed** | `ConsistencyTest` (`ref==opt` parity), `PoliciesAndDeleteTest`, `CapacityOptimizerTest`, `WorkloadTest`, `BenchmarkTest`, `CliTest` |
| **FastAPI Backend** | `python -m pytest -v` | **32 / 32 passed** | All 8 modules against real `resora-engine.jar`, Fenwick vs brute-force, Mattson vs Java LRU, strict CSV, `workspace_id` isolation, offline Redis + fake client CRUD, 422/400 validation |
| **React Frontend** | `npm run lint && npm run build` | **0 warnings · 0 errors** | Oxlint (24 files, 96 rules), strict `tsc -b`, Vite 8 production bundle |

### Live Production Smoke Test (`https://resora-platform.onrender.com`)
| Check | Endpoint | Observed Result |
|---|---|---|
| React SPA | `GET /` | `200 OK` (serves `index.html` with `#root`) |
| Health Probe | `GET /health` | `ok: true`, Java `17`, `jarPresent: true`, `sqliteOk: true`, all 7 modules `active` |
| Java Engine | `POST /api/cache/compare` | `200 OK` (`FIFO 16.7%`, `LRU 33.3%`, `LFU 33.3%`) |
| Live Redis | `GET /api/redis/health` | `connected: true` (in-container Redis `6.0.16`, `101.15 ms` RTT) |
| Saved Benchmarks | `GET /api/cache/benchmarks/saved?suite=e1-cap100` | `200 OK` (`96` rows) |
| Multi-User Isolation | `POST/GET/DELETE /api/history` | `smoke_a` created `id=1`, `smoke_b` saw `0` runs, cleaned up |

---

## 12. Local Development, Docker & Render Deployment Runbook

### Run Locally (Windows PowerShell)
```powershell
# 1. Configure JDK 17+ & Maven
. .\scripts\dev-env.ps1

# 2. Build & test Java engine
cd resora-engine; mvn test; mvn package -DskipTests; cd ..

# 3. Optional: start local Redis 7 for Module F
docker compose up -d redis

# 4. Start FastAPI backend (http://localhost:8000)
cd resora-backend
pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload --port 8000

# 5. Start React frontend (http://localhost:5173)
cd resora-frontend
npm ci
npm.cmd run dev

# 6. Run full verification (Java + Python + Frontend)
.\scripts\verify-all.ps1
```

### Build & Run Single-Container Docker Image
```bash
docker build -t resora-platform .
docker run -p 8000:8000 resora-platform
```

### Deploy on Render (Blueprint)
- Open `https://render.com/deploy?repo=https://github.com/abhiram5856/Resora`
- Uses `render.yaml` (`runtime: docker`, `plan: free`, `autoDeploy: true`, `healthCheckPath: /health`).
- Note: Render Free tier spins down after ~15 min of inactivity; first request after sleep takes ~30s to cold-start.

---

## 13. Viva & Judge Q&A Preparation Sheet

**Q1. Why did you keep Java for the cache engine and Python/FastAPI for the API layer?**
> Java 17 gives strict static typing, predictable JVM heap/allocation instrumentation (`ThreadMXBean`), and OpenJDK JMH `-prof gc` cross-verification for `O(1)` vs `O(n)` benchmarks. FastAPI excels at Pydantic v2 schema validation, async subprocess orchestration, multipart CSV uploads, and clean OpenAPI docs. They communicate over a stateless stdin/stdout JSON CLI contract.

**Q2. How do you guarantee your `O(1)` optimized cache policies are bug-free?**
> Every deterministic policy (`FIFO`, `LRU`, `LFU`, `MRU`, `TTL`) has a simple `O(n)` `LinkedList` reference oracle. `CorrectnessVerifier` compares `hit/miss`, evicted key, expired key, full victim-first cache state, and final `CacheStats` at every step—both in JUnit (`ConsistencyTest`) and immediately before every benchmark run.

**Q3. How does `LfuOptimized` achieve `O(1)` with deterministic tie-breaking?**
> It maintains `Map<String, Entry>` for `O(1)` key lookup, `Map<Integer, LinkedHashSet<String>>` grouping keys by frequency, and an integer `minFreq`. On access, the key is removed from its old bucket and appended to `freq + 1`; if the old bucket equals `minFreq` and becomes empty, `minFreq` increments. On eviction, `buckets.get(minFreq).iterator().next()` returns the **oldest (LRU)** key in the minimum-frequency bucket in `O(1)`.

**Q4. Why does `LRU` beat `LFU` on Recency-Biased traffic by +44.7 pp?**
> On `RecencyBiased` workloads (`p=0.7, window=10`), the active working set shifts over time. Old keys accumulate high frequencies during earlier bursts, so `LFU` keeps them pinned and repeatedly evicts newly arriving hot keys (`28.37%` hit ratio). `LRU` adapts immediately to recency (`73.05%` hit ratio).

**Q5. How does the Trace Analyzer compute Mattson's LRU hit-ratio curve in `O(N log N)`?**
> Instead of scanning backward through a stack in `O(N²)`, we store a `1` at each key's last access index in a Fenwick Tree (`Binary Indexed Tree`). The number of distinct intervening keys since the previous access is `query(i - 1) - query(prev)` in `O(log N)`. By Mattson's Stack Theorem, unit-sized LRU of capacity `C` hits if and only if that reuse distance is `< C`.

**Q6. Why did you not add login/authentication or a separate cloud database?**
> By design: evaluators should test all 8 modules in one click without signup friction. Instead of an auth database, each browser generates an anonymous `X-Resora-Workspace` UUID stored in `localStorage`, and embedded SQLite (`WAL` mode) partitions saved runs by `workspace_id` so concurrent users never interfere with each other.

**Q7. Why does Redis eviction differ from our Java `LfuOptimized` / `LruOptimized`?**
> Maintaining exact global doubly-linked lists across millions of keys costs significant pointer RAM in C. Real Redis uses approximate sampling (`maxmemory-samples`, default 5) with a 24-bit LRU clock or an 8-bit logarithmic Morris LFU counter. Module F lets users observe that difference live side by side against our exact Java engine.

**Q8. What was the hardest deployment problem you caught and fixed?**
> During our pre-flight Render audit we caught three production risks before deploying: (1) `python-multipart` was missing from `requirements.txt` (needed by `POST /api/traces/analyze-file`), (2) Redis needed `--dir /tmp --save ""` so it wouldn't try writing RDB snapshots to a read-only directory, and (3) capping JVM heap (`-Xmx160m -XX:+UseSerialGC`) + `RESORA_MAX_CONCURRENT=1` keeps Java + FastAPI + Redis safely under Render's 512 MB free-tier memory limit.
