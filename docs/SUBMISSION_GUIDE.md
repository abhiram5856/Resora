# RESORA — Being Zero SNIST Y24 G1 Evaluation Submission Guide

This document contains every ready-to-submit text, checklist item, and verification summary for **RESORA** (`Intelligent Resource Management & Systems Optimization Platform`).

---

## 1. Google Form Field Summary

| Form Field | Status / Value |
|---|---|
| **Email** | `cheppanubrother175@gmail.com` |
| **Team Number \*** | *(Enter your assigned Team Number — tell the assistant if you want it stamped onto Slide 1 of the PDF/PPTX and submitted)* |
| **Deployed Project URL \*** | Ready to deploy via [`Dockerfile`](../Dockerfile) + [`render.yaml`](../render.yaml) (single-URL React + FastAPI + Java 17 + Redis 7 service) |
| **Project Presentation (PPT/PDF) \*** | [`docs/RESORA_Presentation.pdf`](RESORA_Presentation.pdf) (`2.18 MB`, 11 retro-styled slides) or [`docs/RESORA_Presentation.pptx`](RESORA_Presentation.pptx) (`0.40 MB`) — both under the 10 MB limit |
| **Demo Video Link (2–3 min)** | Existing crisp walkthrough: [`docs/media/resora-demo.mp4`](media/resora-demo.mp4) (`1:40`, `1440x900`, `9.22 MB`). See Section 3 below for uploading or extending to `2:20` with voiceover. |
| **Uniqueness Statement \*** | Ready to paste (see Section 2 below) |

---

## 2. "What makes your project unique?" — Ready-to-Paste Responses

### Option A — Concise Form-Ready Version (Recommended for Google Form)

> Instead of building an isolated single-algorithm visualizer, **RESORA** integrates eight coupled systems modules—OS CPU/Memory/Cluster Allocators, a Java 17+ Cache Engine, an $O(N \log N)$ Trace Analyzer, a Load Balancing Lab, a Multi-Region Distributed Edge Lab, a Live Redis 7 Lab, a Capacity Planner, and a JMH Benchmark Studio—into one end-to-end engineering workbench.
>
> Key differentiators and engineering decisions:
> 1. **Dual-Implementation Differential Oracle:** Every Java cache policy (`FIFO`, `LRU`, `LFU`, `MRU`, `TTL`) is implemented twice—an $O(n)$ `LinkedList` reference baseline and an $O(1)$ `HashMap` + sentinel `DoublyLinkedList`/`LinkedHashSet` engine (plus $O(1)$ swap-with-last `RANDOM`)—and `CorrectnessVerifier` asserts exact step-by-step parity (`hit/miss`, evicted/expired keys, state, stats) before timing any benchmark.
> 2. **Mathematically Grounded Trace & Capacity Sizing:** Uploaded CSV logs undergo strict row validation (zero silent drops) and an $O(N \log N)$ Fenwick-tree stack-distance pass to compute exact Mattson LRU hit-ratio curves, while `CapacityOptimizer` uses Kneedle perpendicular-chord knee detection to pinpoint diminishing-returns cache sizing.
> 3. **Verified Speedup & Allocation Telemetry:** Optimized engines achieve **18.4x** speedup at `cap=100` (500k Zipfian), **71.4x** at `cap=500`, and **627.2x** at `cap=5,000`, proving both the Zipfian (`LFU 64.4%` vs `LRU 57.6%`) vs Recency (`LRU 73.0%` vs `LFU 28.4%`) trade-off and space-time heap cost (`~353 KB` vs `240–280 KB`), with optimized `ThreadMXBean` allocation rates matching OpenJDK JMH `-prof gc` within `0.01 B/op`.
> 4. **Live Redis 7 vs Exact Theory Contrast:** Integrates real `redis:7-alpine` RESP commands to demonstrate why Redis's approximated 24-bit LRU and 8-bit Morris LFU sampling (`maxmemory-samples`) diverge from exact $O(1)$ data structures.
> 5. **Intentionally Zero-Login & Strict Honesty Model:** Explicitly omitted login/auth walls and external user/cloud databases so evaluators access every module in 1 click—using embedded SQLite (`resora.db`, WAL mode) scoped by anonymous browser header `X-Resora-Workspace` for multi-user isolation—while cleanly separating real JVM/Redis measurements, exact trace math, and discrete-event simulations (`28/28` JUnit 5 tests, `32/32` FastAPI `pytest` integration tests, `0` lint/TS errors).

---

## 3. Demo Video (`resora-demo.mp4`) & 2:20 Narration Script

- **Current Video:** [`docs/media/resora-demo.mp4`](media/resora-demo.mp4) (`00:01:40`, `1440x900`, `9.22 MB`, silent UI walkthrough).
  - Covers: Overview (`0:00–0:09`), Resource Allocator CPU + Memory (`0:10–0:25`), Cache Engine Simulator + Capacity Optimizer (`0:26–0:44`), Trace Analyzer (`0:45–0:55`), Load Balancer A/B (`0:56–1:05`), Distributed Lab (`1:06–1:16`), Capacity Planner (`1:17–1:25`), and Benchmark Studio + Dark Mode (`1:26–1:40`).
- **Tip:** You can upload `resora-demo.mp4` as-is (YouTube Unlisted or Google Drive with "Anyone with the link can view"), **or** record a 2:20 screen + voiceover walkthrough adding **Redis Lab** using the timed script below:

### Timed 2:20 Narration Script
1. **`0:00–0:15` — Overview & Architecture:** *"This is RESORA, an 8-module systems optimization platform built with a Java 17+ algorithm engine, a FastAPI backend with SQLite run history, a React 19 TypeScript dashboard, and live Redis 7. Notice our interactive systems pipeline and saved benchmark KPIs showing up to 24.0x speedup at cap=100 (and up to 736x at cap=5,000)."*
2. **`0:15–0:35` — Module A (Resource Allocator):** *"In Resource Allocator, we compare FCFS, SJF, Priority with aging, and Round-Robin across multi-core Gantt timelines using Jain's Fairness Index. Switching to Contiguous Memory shows First-Fit failing at 300 MB due to external fragmentation, while Best-Fit achieves 100% allocation."*
3. **`0:35–0:55` — Module B (Cache Engine & Kneedle Optimizer):** *"Our Java engine supports GET, PUT, DELETE, and RESET across FIFO, LRU, LFU, MRU, RANDOM, and TTL with step-by-step Before-to-After state playback. In Capacity Optimizer, Kneedle knee detection automatically picks the diminishing-returns sweet spot—LFU at 100 slots on Zipfian traffic."*
4. **`0:55–1:15` — Module C (Trace Analyzer):** *"In Trace Analyzer, strict CSV validation flags malformed rows instead of silently dropping them, while our O(N log N) Fenwick tree computes exact Mattson LRU hit curves and replays traces directly into the Cache Engine."*
5. **`1:15–1:35` — Module D & G (Load Balancer & Distributed Lab):** *"Load Balancer runs deterministic A/B comparisons with mid-stream server failures—proving Least Connections drops fewer requests than Round Robin on heterogeneous nodes. Distributed Lab simulates multi-region Edge PoPs, showing how invalidate-on-write eliminates stale reads."*
6. **`1:35–1:55` — Module F (Redis Lab) & Module E (Capacity Planner):** *"In Redis Lab, we run live Redis RESP commands and compare Redis's sampled LRU/LFU approximation against Java's exact O(1) eviction. Capacity Planner ties trace hit ratios, load balancing, and node CPU/RAM together across 7 stress scenarios."*
7. **`1:55–2:20` — Module H (Benchmark Studio) & Closing:** *"Finally, Benchmark Studio visualizes our E1–E5 benchmark suites—proving up to 627x speedup at cap=5,000, Zipfian vs Recency trade-offs, and JMH allocation parity—all verified by 59 automated Java and Python tests."*

---

## 4. Deployment Guide (Single-URL Render Docker Blueprint)

We added production deployment support directly to RESORA:
- [`Dockerfile`](../Dockerfile): 3-stage build (Maven Java 17 shaded JAR + Node 22 Vite React SPA + Eclipse Temurin 17 JRE + Python 3 FastAPI + bundled `redis-server` on `127.0.0.1:6379`).
- [`render.yaml`](../render.yaml): Render Blueprint targeting `/health` with `RESORA_MAX_CONCURRENT=2` and `RESORA_DB_PATH=/tmp/resora.db`.
- [`resora-backend/app/main.py`](../resora-backend/app/main.py): Automatically serves `resora-frontend/dist` SPA assets and `index.html` while keeping `/api/*`, `/health`, and `/docs` intact.

**Steps to go live:**
1. Push the updated commits to `https://github.com/abhiram5856/Resora`.
2. Open [Render Dashboard](https://dashboard.render.com) → **New +** → **Blueprint** → select `abhiram5856/Resora`.
3. Wait for the Docker build & `/health` check to turn green (`~3–5 min`), then verify:
   - `https://<your-service>.onrender.com/` loads the full RESORA dashboard.
   - `https://<your-service>.onrender.com/health` returns `{"ok": true, ...}`.
   - Redis Lab (`Module F`) shows live `connected: true` via the in-container Redis 7 daemon.
