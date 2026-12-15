"""Algorithm trade-off metadata for Module D (Load Balancing Lab)."""

ALGORITHM_PLAYBOOK: dict[str, dict[str, str]] = {
    "ROUND_ROBIN": {
        "name": "Round Robin",
        "whenBest": "Homogeneous backend servers processing uniform, short-lived requests.",
        "whenPoor": "Fails or drops traffic when server capacities differ or request processing times vary widely (connection buildup goes unnoticed).",
    },
    "WEIGHTED_ROUND_ROBIN": {
        "name": "Weighted Round Robin (Smooth)",
        "whenBest": "Heterogeneous server capacities (e.g., 4-core vs 16-core nodes) with predictable per-request cost.",
        "whenPoor": "Cannot adapt if heavy queries stall a high-weight server mid-flight while lighter nodes sit idle.",
    },
    "LEAST_CONNECTIONS": {
        "name": "Least Connections",
        "whenBest": "Variable request durations (long-lived downloads, mixed slow/fast queries) and uneven server saturation.",
        "whenPoor": "Can momentarily flood a newly recovered cold server ('herd effect') or miss slow-but-uncongested nodes if weights differ without weighting.",
    },
    "RANDOM": {
        "name": "Random",
        "whenBest": "Stateless distributed proxies where zero cross-worker coordination is desired at high scale.",
        "whenPoor": "Short-term statistical variance causes temporary imbalance on small server pools or low request counts.",
    },
    "LEAST_RESPONSE_TIME": {
        "name": "Least Response Time",
        "whenBest": "Backend pools with variable hardware performance, noisy neighbors, or degrading network latency.",
        "whenPoor": "If EWMA telemetry lags or one fast-failing server returns instant 500s (not modeled here), traffic can skew toward it.",
    },
    "IP_HASH": {
        "name": "IP Hash (Deterministic Client Affinity)",
        "whenBest": "Stateful sessions or local L1 in-memory caches where routing the same client IP to the same node maximizes cache locality.",
        "whenPoor": "Hot/NATted client IPs (e.g., corporate gateway) create severe load imbalance; server loss shifts hashed buckets.",
    },
}


def compare_verdict(algo_a: str, res_a: dict, algo_b: str, res_b: dict) -> str:
    ma, mb = res_a["metrics"], res_b["metrics"]
    if ma["failedRequests"] != mb["failedRequests"]:
        winner = algo_a if ma["failedRequests"] < mb["failedRequests"] else algo_b
        loser_fails = max(ma["failedRequests"], mb["failedRequests"])
        win_fails = min(ma["failedRequests"], mb["failedRequests"])
        return (
            f"{winner} dropped fewer requests ({win_fails} vs {loser_fails}) on the identical traffic and failure schedule."
        )
    if abs(ma["avgSimulatedLatencyMs"] - mb["avgSimulatedLatencyMs"]) > 0.5:
        winner = algo_a if ma["avgSimulatedLatencyMs"] < mb["avgSimulatedLatencyMs"] else algo_b
        return (
            f"{winner} delivered lower average simulated latency "
            f"({min(ma['avgSimulatedLatencyMs'], mb['avgSimulatedLatencyMs']):.1f} ms vs "
            f"{max(ma['avgSimulatedLatencyMs'], mb['avgSimulatedLatencyMs']):.1f} ms)."
        )
    winner = algo_a if ma["unbalancedWorkloadPct"] <= mb["unbalancedWorkloadPct"] else algo_b
    return (
        f"{winner} achieved tighter load balance (imbalance CV "
        f"{min(ma['unbalancedWorkloadPct'], mb['unbalancedWorkloadPct']):.1f}% vs "
        f"{max(ma['unbalancedWorkloadPct'], mb['unbalancedWorkloadPct']):.1f}%)."
    )
