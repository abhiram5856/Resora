"""Discrete-event load balancing & failover simulator (Module D)."""
import hashlib
import math
import random
from dataclasses import dataclass, field
from typing import Any

from .explainer import ALGORITHM_PLAYBOOK, compare_verdict


@dataclass
class _ServerState:
    id: str
    capacity: int
    weight: int
    base_latency_ms: float
    latency_penalty_ms: float
    status: str  # "healthy" | "down"
    active_end_ticks: list[int] = field(default_factory=list)
    assigned: int = 0
    failed: int = 0
    peak_active: int = 0
    ewma_latency_ms: float = 0.0
    total_latency_ms: float = 0.0
    util_samples: list[float] = field(default_factory=list)
    current_wrr_weight: int = 0

    def __post_init__(self) -> None:
        self.ewma_latency_ms = self.base_latency_ms


def build_request_stream(
    num_requests: int,
    rps_per_tick: int,
    base_duration_ticks: int,
    duration_jitter: int,
    client_pool_size: int,
    seed: int,
    custom_client_ips: list[str] | None = None,
) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    stream: list[dict[str, Any]] = []
    for i in range(num_requests):
        tick = i // max(1, rps_per_tick)
        jitter = rng.randint(0, duration_jitter) if duration_jitter > 0 else 0
        dur = max(1, base_duration_ticks + jitter)
        if custom_client_ips:
            client_ip = custom_client_ips[i % len(custom_client_ips)]
        else:
            # Slight deterministic client mix including occasional repeat client IPs
            cid = rng.randint(1, max(1, client_pool_size))
            client_ip = f"10.24.{cid // 255}.{(cid % 254) + 1}"
        stream.append({"index": i, "tick": tick, "durationTicks": dur, "clientIp": client_ip})
    return stream


def simulate_load_balancer(
    algorithm: str,
    servers_cfg: list[dict[str, Any]],
    stream: list[dict[str, Any]],
    failure_events: list[dict[str, Any]],
    seed: int = 42,
) -> dict[str, Any]:
    algo = algorithm.upper()
    if algo not in ALGORITHM_PLAYBOOK:
        raise ValueError(f"Unsupported load balancing algorithm '{algorithm}'")

    servers = [
        _ServerState(
            id=s["id"],
            capacity=int(s["capacity"]),
            weight=int(s.get("weight", 1)),
            base_latency_ms=float(s["baseLatencyMs"]),
            latency_penalty_ms=float(s.get("latencyPenaltyPerConnMs", 5.0)),
            status=s.get("initialStatus", "healthy"),
        )
        for s in servers_cfg
    ]
    srv_by_id = {s.id: s for s in servers}

    events_by_req: dict[int, list[dict[str, Any]]] = {}
    for ev in failure_events:
        events_by_req.setdefault(int(ev["atRequestIndex"]), []).append(ev)

    rng = random.Random(seed)
    rr_cursor = 0
    latencies: list[float] = []
    events_log: list[dict[str, Any]] = []
    timeline_buckets: dict[int, dict[str, Any]] = {}
    failed_total = 0

    for req in stream:
        req_idx = req["index"]
        t = req["tick"]
        dur = req["durationTicks"]
        client_ip = req["clientIp"]

        # 1. Release completed in-flight connections at tick t
        for s in servers:
            if s.active_end_ticks:
                s.active_end_ticks = [end for end in s.active_end_ticks if end > t]

        # 2. Apply scheduled health / failure / recovery events at req_idx
        for ev in events_by_req.get(req_idx, []):
            target = srv_by_id.get(ev["serverId"])
            if target is not None:
                prev_status = target.status
                target.status = ev["newStatus"]
                dropped_inflight = 0
                if target.status == "down" and target.active_end_ticks:
                    dropped_inflight = len(target.active_end_ticks)
                    target.active_end_ticks.clear()
                    target.failed += dropped_inflight
                    failed_total += dropped_inflight
                events_log.append(
                    {
                        "requestIndex": req_idx,
                        "tick": t,
                        "serverId": target.id,
                        "fromStatus": prev_status,
                        "toStatus": target.status,
                        "droppedInFlight": dropped_inflight,
                    }
                )

        healthy = [s for s in servers if s.status == "healthy"]
        if not healthy:
            failed_total += 1
            continue

        chosen: _ServerState
        if algo == "ROUND_ROBIN":
            chosen = healthy[rr_cursor % len(healthy)]
            rr_cursor += 1
        elif algo == "WEIGHTED_ROUND_ROBIN":
            total_w = sum(s.weight for s in healthy)
            for s in healthy:
                s.current_wrr_weight += s.weight
            chosen = max(healthy, key=lambda s: s.current_wrr_weight)
            chosen.current_wrr_weight -= total_w
        elif algo == "LEAST_CONNECTIONS":
            chosen = min(
                healthy,
                key=lambda s: (
                    len(s.active_end_ticks) >= s.capacity,
                    len(s.active_end_ticks),
                    len(s.active_end_ticks) / s.capacity,
                ),
            )
        elif algo == "RANDOM":
            chosen = rng.choice(healthy)
        elif algo == "LEAST_RESPONSE_TIME":
            chosen = min(
                healthy,
                key=lambda s: (
                    len(s.active_end_ticks) >= s.capacity,
                    s.ewma_latency_ms * (1.0 + len(s.active_end_ticks) / s.capacity),
                    len(s.active_end_ticks),
                ),
            )
        else:  # IP_HASH
            digest = hashlib.sha256(client_ip.encode("utf-8")).hexdigest()
            chosen = healthy[int(digest, 16) % len(healthy)]

        active_now = len(chosen.active_end_ticks)
        if active_now >= chosen.capacity:
            chosen.failed += 1
            failed_total += 1
        else:
            load_ratio = active_now / chosen.capacity
            sim_latency = chosen.base_latency_ms + load_ratio * chosen.latency_penalty_ms * chosen.capacity * 0.25
            chosen.active_end_ticks.append(t + dur)
            chosen.assigned += 1
            chosen.peak_active = max(chosen.peak_active, len(chosen.active_end_ticks))
            chosen.total_latency_ms += sim_latency
            chosen.ewma_latency_ms = 0.7 * chosen.ewma_latency_ms + 0.3 * sim_latency
            latencies.append(sim_latency)

        # Record utilization snapshot per tick (compressed)
        bucket_tick = t
        snap = timeline_buckets.setdefault(bucket_tick, {"tick": bucket_tick})
        for s in servers:
            util = (len(s.active_end_ticks) / s.capacity) * 100.0 if s.status == "healthy" else 0.0
            s.util_samples.append(util)
            snap[s.id] = round(util, 1)

    total_reqs = len(stream)
    succeeded = sum(s.assigned for s in servers)
    assigned_counts = [s.assigned for s in servers]
    mean_assigned = sum(assigned_counts) / len(assigned_counts) if assigned_counts else 0.0
    if mean_assigned > 0 and len(assigned_counts) > 1:
        variance = sum((c - mean_assigned) ** 2 for c in assigned_counts) / len(assigned_counts)
        imbalance_pct = (math.sqrt(variance) / mean_assigned) * 100.0
    else:
        imbalance_pct = 0.0

    lat_sorted = sorted(latencies)
    avg_lat = sum(lat_sorted) / len(lat_sorted) if lat_sorted else 0.0
    p95_lat = lat_sorted[min(len(lat_sorted) - 1, int(0.95 * (len(lat_sorted) - 1)))] if lat_sorted else 0.0

    server_stats = []
    max_util = 0.0
    for s in servers:
        avg_s_util = (sum(s.util_samples) / len(s.util_samples)) if s.util_samples else 0.0
        peak_u = (s.peak_active / s.capacity) * 100.0
        max_util = max(max_util, peak_u)
        server_stats.append(
            {
                "id": s.id,
                "capacity": s.capacity,
                "weight": s.weight,
                "assignedRequests": s.assigned,
                "sharePercent": (s.assigned / succeeded) * 100.0 if succeeded > 0 else 0.0,
                "failedRequests": s.failed,
                "peakActiveConnections": s.peak_active,
                "peakUtilizationPct": peak_u,
                "avgUtilizationPct": avg_s_util,
                "avgSimulatedLatencyMs": (s.total_latency_ms / s.assigned) if s.assigned > 0 else 0.0,
                "finalStatus": s.status,
            }
        )

    # Sample timeline down to <= 60 points for crisp charts
    ordered_timeline = [timeline_buckets[k] for k in sorted(timeline_buckets)]
    if len(ordered_timeline) > 60:
        step = max(1, len(ordered_timeline) // 60)
        ordered_timeline = ordered_timeline[::step]

    return {
        "algorithm": algo,
        "metrics": {
            "totalRequests": total_reqs,
            "succeededRequests": succeeded,
            "failedRequests": failed_total,
            "failureRate": failed_total / total_reqs if total_reqs > 0 else 0.0,
            "avgSimulatedLatencyMs": avg_lat,
            "p95SimulatedLatencyMs": p95_lat,
            "maxServerUtilizationPct": max_util,
            "unbalancedWorkloadPct": imbalance_pct,
        },
        "servers": server_stats,
        "timeline": ordered_timeline,
        "eventsLog": events_log,
        "playbook": ALGORITHM_PLAYBOOK[algo],
        "simulationAssumption": "Discrete-tick proxy simulator: capacity caps concurrent active connections per node; latency scales linearly with active connection ratio.",
    }


def compare_load_balancers(
    algo_a: str,
    algo_b: str,
    servers_cfg: list[dict[str, Any]],
    stream: list[dict[str, Any]],
    failure_events: list[dict[str, Any]],
    seed: int = 42,
) -> dict[str, Any]:
    res_a = simulate_load_balancer(algo_a, servers_cfg, stream, failure_events, seed)
    res_b = simulate_load_balancer(algo_b, servers_cfg, stream, failure_events, seed)
    return {
        "verdict": compare_verdict(algo_a, res_a, algo_b, res_b),
        "results": [res_a, res_b],
    }
