"""Integrated Capacity Planning & Bottleneck Analysis Engine (Module E)."""
from typing import Any

from ..java_bridge import call_engine

SCENARIO_PROFILES: dict[str, dict[str, Any]] = {
    "normal_traffic": {
        "label": "Normal Traffic",
        "description": "Steady baseline request load across healthy backend nodes.",
        "rpsMultipliers": [1.0] * 10,
        "cpuFactor": 1.0,
        "ramDemandFactor": 1.0,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0] * 10,
    },
    "traffic_spike": {
        "label": "Traffic Spike",
        "description": "Sudden 3.5x flash-sale spike during periods 3–5 before returning to baseline.",
        "rpsMultipliers": [1.0, 1.2, 3.2, 3.5, 2.8, 1.6, 1.1, 1.0, 1.0, 1.0],
        "cpuFactor": 1.0,
        "ramDemandFactor": 1.0,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0] * 10,
    },
    "gradual_growth": {
        "label": "Gradual Workload Growth",
        "description": "Sustained organic growth climbing from 1.0x to 2.5x RPS.",
        "rpsMultipliers": [1.0, 1.15, 1.3, 1.45, 1.65, 1.85, 2.0, 2.2, 2.35, 2.5],
        "cpuFactor": 1.0,
        "ramDemandFactor": 1.0,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0] * 10,
    },
    "resource_shortage": {
        "label": "Resource Shortage",
        "description": "Cluster compute/RAM constrained to 55% of nominal capacity (e.g., noisy neighbors or quota limits).",
        "rpsMultipliers": [1.0] * 10,
        "cpuFactor": 0.55,
        "ramDemandFactor": 1.6,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0] * 10,
    },
    "high_memory_demand": {
        "label": "High Memory Demand",
        "description": "Memory-heavy payloads multiplying per-request RAM footprint by 3.5x.",
        "rpsMultipliers": [1.0, 1.1, 1.25, 1.4, 1.4, 1.3, 1.2, 1.1, 1.0, 1.0],
        "cpuFactor": 1.0,
        "ramDemandFactor": 3.5,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0] * 10,
    },
    "uneven_distribution": {
        "label": "Uneven Workload Distribution",
        "description": "Hot client affinity / sticky routing concentrates 68% of origin misses on a single server.",
        "rpsMultipliers": [1.2] * 10,
        "cpuFactor": 1.0,
        "ramDemandFactor": 1.0,
        "hotNodeShareOverride": 0.68,
        "failedServersAtPeriod": [0] * 10,
    },
    "sudden_server_failure": {
        "label": "Sudden Server Failure",
        "description": "One backend node fails abruptly during periods 3–6 and recovers at period 7.",
        "rpsMultipliers": [1.0, 1.1, 1.2, 1.2, 1.2, 1.2, 1.2, 1.1, 1.0, 1.0],
        "cpuFactor": 1.0,
        "ramDemandFactor": 1.0,
        "hotNodeShareOverride": None,
        "failedServersAtPeriod": [0, 0, 1, 1, 1, 1, 0, 0, 0, 0],
    },
}

_LB_HOT_SHARE: dict[str, float] = {
    "ROUND_ROBIN": 1.0,
    "WEIGHTED_ROUND_ROBIN": 1.0,
    "LEAST_CONNECTIONS": 1.02,
    "LEAST_RESPONSE_TIME": 1.02,
    "RANDOM": 1.15,
    "IP_HASH": 1.35,
}


def _simulate_periods(
    profile: dict[str, Any],
    base_rps: float,
    hit_ratio: float,
    server_count: int,
    cpu_per_server: float,
    ram_gb_per_server: float,
    lb_algorithm: str,
    allocation_strategy: str,
    assumptions: dict[str, float],
    cache_cap_slots: int,
) -> dict[str, Any]:
    cpu_per_req = assumptions["cpuPerOriginReq"]
    ram_mb_per_req = assumptions["ramMbPerConcurrentReq"] * profile["ramDemandFactor"]
    hit_lat = assumptions["cacheHitLatencyMs"]
    miss_lat = assumptions["originMissLatencyMs"]

    # Slight allocation efficiency factor reflecting head-of-line vs fair scheduling under contention
    alloc_eff = {"FCFS": 0.90, "PRIORITY": 0.95, "WEIGHTED_FAIR": 0.98}.get(allocation_strategy, 0.95)

    periods = []
    shortage_periods = 0
    total_incoming = 0.0
    total_completed = 0.0
    max_cpu_pct = 0.0
    max_ram_pct = 0.0
    cpu_saturated = 0
    ram_saturated = 0

    for idx in range(10):
        rps = base_rps * profile["rpsMultipliers"][idx]
        origin_rps = rps * (1.0 - hit_ratio)
        failed = profile["failedServersAtPeriod"][idx]
        healthy = max(1, server_count - failed)

        if profile["hotNodeShareOverride"] is not None and healthy > 1:
            hot_share = profile["hotNodeShareOverride"]
        else:
            hot_share = min(1.0, _LB_HOT_SHARE.get(lb_algorithm, 1.0) / healthy)

        peak_node_rps = origin_rps * hot_share
        eff_cpu_cap = cpu_per_server * profile["cpuFactor"] * alloc_eff
        eff_ram_mb_cap = ram_gb_per_server * 1024.0 * profile["cpuFactor"]

        node_cpu_needed = peak_node_rps * cpu_per_req
        node_ram_needed_mb = peak_node_rps * ram_mb_per_req * 0.25  # avg 250ms residency concurrency factor

        cpu_util_pct = (node_cpu_needed / max(0.01, eff_cpu_cap)) * 100.0
        ram_util_pct = (node_ram_needed_mb / max(1.0, eff_ram_mb_cap)) * 100.0

        max_cpu_pct = max(max_cpu_pct, cpu_util_pct)
        max_ram_pct = max(max_ram_pct, ram_util_pct)

        peak_util = max(cpu_util_pct, ram_util_pct)
        completion_ratio = min(1.0, 100.0 / peak_util) if peak_util > 100.0 else 1.0
        if peak_util > 100.0:
            shortage_periods += 1
            if cpu_util_pct >= ram_util_pct:
                cpu_saturated += 1
            else:
                ram_saturated += 1

        total_incoming += rps
        total_completed += rps * completion_ratio

        queue_penalty = max(0.0, (peak_util - 70.0) * 1.4)
        backend_lat = miss_lat + queue_penalty
        effective_lat = hit_ratio * hit_lat + (1.0 - hit_ratio) * backend_lat

        periods.append(
            {
                "period": idx + 1,
                "incomingRps": round(rps, 1),
                "originMissRps": round(origin_rps, 1),
                "healthyServers": healthy,
                "peakNodeCpuPct": round(cpu_util_pct, 1),
                "peakNodeRamPct": round(ram_util_pct, 1),
                "completionPct": round(completion_ratio * 100.0, 1),
                "effectiveLatencyMs": round(effective_lat, 2),
                "bottleneckActive": peak_util > 90.0,
            }
        )

    cache_gb = (cache_cap_slots * assumptions["entrySizeBytes"]) / (1024.0 ** 3)
    hourly_cost = (
        server_count * cpu_per_server * assumptions["costPerCpuCoreHr"]
        + server_count * ram_gb_per_server * assumptions["costPerGbRamHr"]
        + max(0.01, cache_gb) * assumptions["costPerGbCacheHr"]
    )

    return {
        "periods": periods,
        "summary": {
            "avgIncomingRps": round(total_incoming / 10.0, 1),
            "workloadCompletionRate": total_completed / total_incoming if total_incoming > 0 else 1.0,
            "shortagePeriods": shortage_periods,
            "peakNodeCpuPct": round(max_cpu_pct, 1),
            "peakNodeRamPct": round(max_ram_pct, 1),
            "avgEffectiveLatencyMs": round(sum(p["effectiveLatencyMs"] for p in periods) / 10.0, 2),
            "estimatedHourlyCostUsd": round(hourly_cost, 4),
            "cpuSaturatedPeriods": cpu_saturated,
            "ramSaturatedPeriods": ram_saturated,
        },
    }


async def plan_capacity(req: dict[str, Any]) -> dict[str, Any]:
    scenario_key = req["scenario"]
    profile = SCENARIO_PROFILES[scenario_key]
    assumptions = req["assumptions"]

    # 1. Measure real cache hit-ratio curve using Module B Java Engine
    workload_reqs: list[str]
    if req.get("customRequests"):
        workload_reqs = req["customRequests"]
    else:
        wl = await call_engine(
            {
                "command": "workload",
                "type": req["workloadType"],
                "numRequests": 2500,
                "universeSize": req["universeSize"],
                "seed": 42,
            }
        )
        workload_reqs = wl["requests"]

    base_cap = int(req["cacheCapacitySlots"])
    sweep_caps = sorted({0, max(10, base_cap // 4), max(20, base_cap // 2), base_cap, max(50, base_cap * 2), max(100, base_cap * 4)})
    opt = await call_engine(
        {
            "command": "optimize_capacity",
            "requests": workload_reqs,
            "capacities": sweep_caps,
            "algorithms": ["FIFO", "LRU", "LFU"],
            "entrySizeBytes": int(assumptions["entrySizeBytes"]),
            "objective": "balanced_knee",
        }
    )

    chosen_algo = req["cachePolicy"]
    pts_for_algo = {p["capacity"]: p for p in opt["points"] if p["algorithm"] == chosen_algo}
    base_hit_ratio = pts_for_algo[base_cap]["hitRatio"]
    double_cap = max(50, base_cap * 2)
    double_hit_ratio = pts_for_algo[double_cap]["hitRatio"]
    best_opt_point = max(
        (p for p in opt["points"] if p["capacity"] == base_cap),
        key=lambda p: p["hitRatio"],
    )

    # 2. Simulate baseline integrated architecture
    baseline = _simulate_periods(
        profile=profile,
        base_rps=req["baseRps"],
        hit_ratio=base_hit_ratio,
        server_count=req["serverCount"],
        cpu_per_server=req["cpuCoresPerServer"],
        ram_gb_per_server=req["memoryGbPerServer"],
        lb_algorithm=req["lbAlgorithm"],
        allocation_strategy=req["allocationStrategy"],
        assumptions=assumptions,
        cache_cap_slots=base_cap,
    )

    # 3. Compare candidate capacity options (Baseline vs +1 Server vs 2x Cache vs Policy/LB Tuned)
    alt_plus_server = _simulate_periods(
        profile, req["baseRps"], base_hit_ratio,
        req["serverCount"] + 1, req["cpuCoresPerServer"], req["memoryGbPerServer"],
        req["lbAlgorithm"], req["allocationStrategy"], assumptions, base_cap,
    )
    alt_double_cache = _simulate_periods(
        profile, req["baseRps"], double_hit_ratio,
        req["serverCount"], req["cpuCoresPerServer"], req["memoryGbPerServer"],
        req["lbAlgorithm"], req["allocationStrategy"], assumptions, double_cap,
    )
    alt_tuned = _simulate_periods(
        profile, req["baseRps"], best_opt_point["hitRatio"],
        req["serverCount"], req["cpuCoresPerServer"], req["memoryGbPerServer"],
        "LEAST_CONNECTIONS", "WEIGHTED_FAIR", assumptions, base_cap,
    )

    alternatives = [
        {"option": f"Baseline ({req['serverCount']} nodes, {chosen_algo} cap={base_cap})", **baseline["summary"]},
        {"option": f"Scale Out (+1 Server -> {req['serverCount'] + 1} nodes)", **alt_plus_server["summary"]},
        {"option": f"Double Cache ({chosen_algo} cap={double_cap}, hit={double_hit_ratio*100:.1f}%)", **alt_double_cache["summary"]},
        {"option": f"Optimize Policies ({best_opt_point['algorithm']} + LeastConn + WeightedFair)", **alt_tuned["summary"]},
    ]

    # 4. Bottleneck attribution & explainable recommendations
    bs = baseline["summary"]
    recommendations = []
    if bs["peakNodeCpuPct"] > 90.0 or bs["peakNodeRamPct"] > 90.0:
        if bs["ramSaturatedPeriods"] > bs["cpuSaturatedPeriods"]:
            bottleneck = "Memory Saturation on Backend Nodes"
            recommendations.append(
                f"Peak node RAM reached {bs['peakNodeRamPct']}% (causing {bs['shortagePeriods']} shortage period(s)). "
                f"Increase RAM per server or enable {best_opt_point['algorithm']} caching at cap={double_cap} "
                f"({double_hit_ratio * 100:.1f}% hit ratio) to shed origin concurrency."
            )
        else:
            bottleneck = "CPU Saturation on Backend Nodes"
            recommendations.append(
                f"Peak node CPU reached {bs['peakNodeCpuPct']}% ({bs['shortagePeriods']} overloaded period(s)). "
                f"Scaling to {req['serverCount'] + 1} servers lowers completion loss to "
                f"{alt_plus_server['summary']['workloadCompletionRate'] * 100:.1f}% at est. "
                f"${alt_plus_server['summary']['estimatedHourlyCostUsd']:.3f}/hr."
            )
    elif base_hit_ratio < 0.4 and double_hit_ratio - base_hit_ratio >= 0.12:
        bottleneck = "Low Cache Hit Ratio Passing Excess Load to Origin"
        recommendations.append(
            f"Expanding {chosen_algo} cache from {base_cap} to {double_cap} slots raises hit ratio from "
            f"{base_hit_ratio * 100:.1f}% to {double_hit_ratio * 100:.1f}%, dropping average latency from "
            f"{bs['avgEffectiveLatencyMs']} ms to {alt_double_cache['summary']['avgEffectiveLatencyMs']} ms."
        )
    elif scenario_key == "uneven_distribution" or req["lbAlgorithm"] == "IP_HASH":
        bottleneck = "Uneven Load Balancer Distribution (Hotspot Node)"
        recommendations.append(
            "Switch from static affinity/skewed distribution to Least Connections + Weighted Fair allocation "
            f"to bring peak node CPU down to {alt_tuned['summary']['peakNodeCpuPct']}% without adding servers."
        )
    else:
        bottleneck = "Healthy Capacity Headroom"
        recommendations.append(
            f"Current topology sustains {bs['workloadCompletionRate'] * 100:.1f}% completion with "
            f"{bs['peakNodeCpuPct']}% peak CPU and {bs['peakNodeRamPct']}% peak RAM."
        )

    if best_opt_point["algorithm"] != chosen_algo and best_opt_point["hitRatio"] - base_hit_ratio > 0.03:
        recommendations.append(
            f"Policy swap: {best_opt_point['algorithm']} outperforms {chosen_algo} on this workload "
            f"({best_opt_point['hitRatio'] * 100:.1f}% vs {base_hit_ratio * 100:.1f}%) at identical memory slots."
        )

    return {
        "scenario": {"id": scenario_key, "label": profile["label"], "description": profile["description"]},
        "cacheModel": {
            "policy": chosen_algo,
            "capacitySlots": base_cap,
            "measuredHitRatio": base_hit_ratio,
            "recommendedKnee": opt["recommendation"],
            "sweepPoints": [p for p in opt["points"] if p["algorithm"] == chosen_algo],
        },
        "baseline": baseline,
        "alternatives": alternatives,
        "primaryBottleneck": bottleneck,
        "recommendations": recommendations,
        "assumptions": assumptions,
        "costDisclaimer": (
            "Illustrative analytical capacity & cost model using user-configurable unit rates "
            "($/vCPU-hr, $/GB-RAM-hr, $/GB-cache-hr). NOT actual cloud-provider billing."
        ),
    }
