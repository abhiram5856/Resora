# RESORA — Intelligent Resource Management & Systems Optimization Platform

> **Allocate intelligently. Cache efficiently. Scale confidently.**

**RESORA** is a modular, full-stack systems engineering workbench combining Data Structures & Algorithms, Operating Systems, Computer Networks, Systems Performance, and Distributed Infrastructure into one cohesive platform.

---

## Core Architecture

RESORA separates **real execution / measurements**, **exact trace computations**, **real infrastructure integration**, and **deterministic discrete-event simulations** transparently across eight integrated subsystems:

| Module | Name | Engine & Implementation | Boundary & Honesty Model |
|---|---|---|---|
| **A** | **Resource Allocation Engine** | `resora-backend/app/engines/allocator/` (CPU, Contiguous Memory, Multi-Resource Cluster) | Discrete-tick deterministic OS/cluster simulation; does not conflate CPU, RAM, and multi-resource scheduling. |
| **B** | **Intelligent Cache Engine** | `resora-engine/` (Java 17+ shaded JAR evolving CacheX: `FIFO`, `LRU`, `LFU` w/ `LinkedHashSet` buckets, `MRU`, `RANDOM`, `TTL`; `GET`/`PUT`/`DELETE`/`RESET`; Capacity Optimizer) | Real Java DSA execution & step playback; simulation memory model states explicit per-entry byte assumptions. |
| **C** | **Request Trace Analyzer** | `resora-backend/app/engines/trace/` (Strict CSV validator + $O(N \log N)$ Fenwick-tree reuse distance + Mattson LRU curve + Classifier) | Exact calculation on uploaded CSVs; never silently drops malformed rows; 1-click replay into Module B. |
| **D** | **Load Balancing & Traffic Distribution Lab** | `resora-backend/app/engines/load_balancer/` (`ROUND_ROBIN`, Smooth `WEIGHTED_ROUND_ROBIN`, `LEAST_CONNECTIONS`, `RANDOM`, `LEAST_RESPONSE_TIME`, `IP_HASH`) | Discrete-tick proxy simulator with capacity caps, failure/recovery events, and identical-stream A/B comparison. |
| **E** | **Capacity Planning & Optimization** | `resora-backend/app/engines/capacity/` (Connects Trace/Workloads → Java Cache Sweeps → Load Balancing → Compute Nodes) | Evaluates 7 traffic/failure scenarios with editable unit cost rates (explicitly **not** cloud-provider billing). |
| **F** | **Redis Integration Lab** | `resora-backend/app/engines/redis_lab/` + `docker-compose.yml` (`redis:7-alpine`) | Real Redis RESP commands (`GET`, `SET`, `DEL`, `TTL`, bounded `SCAN`, `INFO`, `CONFIG`), 7 guided experiments, and Redis vs Java Engine approximation comparison. |
| **G** | **Distributed Systems Lab** | `resora-backend/app/engines/distributed/` (Multi-region edge PoPs, Origin tier, `none` / `invalidate_on_write` / `async_replicate` modes, mid-stream outages) | Models regional hit ratios, stale read windows, cross-region failovers, and origin traffic offload vs direct-origin latency. |
| **H** | **Benchmark Studio** | `resora-engine/` (`E1–E5` suites & live `SMALL`/`MEDIUM` JVM timing/heap runs) | Precomputed suites & live runs verified for exact step parity before timing; reports median, CV%, throughput, and retained heap. |

---

## Walkthrough Demo Video

- Recorded 1440x900 product walkthrough across Overview, Resource Allocator, Cache Engine, Trace Analyzer, Load Balancer, Distributed Lab, Capacity Planner, and Benchmark Studio: [docs/media/resora-demo.mp4](docs/media/resora-demo.mp4)

---

## Repository Structure

```text
RESORA/
├── README.md
├── docker-compose.yml          # Redis 7 lab container
├── docs/media/resora-demo.mp4  # End-to-end platform walkthrough video
├── scripts/
│   ├── dev-env.ps1             # Configures JDK 17+ & Maven on Windows PowerShell
│   └── verify-all.ps1          # Runs Java JUnit + Python pytest + Frontend lint/tsc/build
├── resora-engine/              # Java 17+ cache engine, CapacityOptimizer & benchmarks
├── resora-jmh/                 # OpenJDK JMH (-prof gc) benchmark harness
├── resora-backend/             # FastAPI modular monolith + SQLite history store & CSV export
└── resora-frontend/            # React 19 + TypeScript + Tailwind v4 + Recharts workstation UI
```

---

## Quick Start (Windows PowerShell)

### 1. Configure Java 17+ & Maven
```powershell
. .\scripts\dev-env.ps1
```

### 2. Build & Test Java Cache Engine
```powershell
cd resora-engine
mvn test
mvn package -DskipTests
cd ..
```

### 3. Optional: Start Local Redis 7 Container (Module F)
```powershell
docker compose up -d redis
```

### 4. Start FastAPI Backend (`http://localhost:8000`)
```powershell
cd resora-backend
pip install -r requirements-dev.txt
python -m uvicorn app.main:app --reload --port 8000
```
OpenAPI docs: `http://localhost:8000/docs`

### 5. Start React Frontend (`http://localhost:5173`)
```powershell
cd resora-frontend
npm ci
npm.cmd run dev
```

### 6. Run Full Verification Suite
```powershell
.\scripts\verify-all.ps1
```
