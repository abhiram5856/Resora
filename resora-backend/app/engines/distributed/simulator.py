"""Discrete-event Edge & Origin Distributed Systems Lab simulator."""
import random
from collections import OrderedDict
from typing import Any


class _EdgeCache:
    def __init__(self, cfg: dict[str, Any]):
        self.id = cfg["id"]
        self.region = cfg["region"]
        self.capacity = int(cfg["cacheCapacity"])
        self.base_rtt_ms = float(cfg["baseRttMs"])
        self.status = cfg.get("initialStatus", "healthy")
        self.entries: OrderedDict[str, tuple[int, int]] = OrderedDict()  # key -> (version, expires_at_tick)
        self.hits = 0
        self.misses = 0
        self.stale_reads = 0
        self.evictions = 0
        self.expirations = 0
        self.routed_requests = 0
        self.latencies: list[float] = []

    def purge_expired(self, tick: int) -> None:
        expired = [k for k, (_, exp) in self.entries.items() if tick >= exp]
        for k in expired:
            del self.entries[k]
            self.expirations += 1

    def get(self, key: str, tick: int, authoritative_version: int) -> tuple[bool, bool]:
        self.purge_expired(tick)
        item = self.entries.get(key)
        if item is None:
            self.misses += 1
            return False, False
        ver, _ = item
        self.entries.move_to_end(key)
        self.hits += 1
        stale = ver < authoritative_version
        if stale:
            self.stale_reads += 1
        return True, stale

    def put(self, key: str, version: int, expires_at: int, tick: int) -> None:
        self.purge_expired(tick)
        if self.capacity <= 0:
            return
        if key in self.entries:
            self.entries[key] = (version, expires_at)
            self.entries.move_to_end(key)
            return
        if len(self.entries) >= self.capacity:
            self.entries.popitem(last=False)
            self.evictions += 1
        self.entries[key] = (version, expires_at)

    def invalidate(self, key: str) -> None:
        self.entries.pop(key, None)


def simulate_distributed_topology(req: dict[str, Any]) -> dict[str, Any]:
    edges = [_EdgeCache(e) for e in req["edges"]]
    edge_by_id = {e.id: e for e in edges}
    origin_rtt = float(req["originRttMs"])
    ttl_ticks = int(req["ttlTicks"])
    rep_mode = req["replicationMode"]
    rep_lag = int(req["replicationLagTicks"])
    num_requests = int(req["numRequests"])
    write_ratio = float(req["writeRatio"])
    key_space = int(req["keyUniverse"])
    seed = int(req["seed"])

    events_by_idx: dict[int, list[dict[str, Any]]] = {}
    for ev in req.get("failureEvents", []):
        events_by_idx.setdefault(int(ev["atRequestIndex"]), []).append(ev)

    rng = random.Random(seed)
    authoritative_versions: dict[str, int] = {f"K{i}": 1 for i in range(key_space)}
    # Pending replication messages: list of (deliver_tick, target_edge_id, kind, key, version, expires_at)
    pending_sync: list[tuple[int, str, str, str, int, int]] = []

    edge_hits = 0
    origin_requests = 0
    total_stale = 0
    cross_region_failovers = 0
    unserved = 0
    latencies: list[float] = []
    baseline_latencies: list[float] = []
    timeline: list[dict[str, Any]] = []
    events_log: list[dict[str, Any]] = []

    for tick in range(num_requests):
        # 1. Deliver due replication / invalidation messages
        still_pending = []
        for msg in pending_sync:
            deliver_tick, target_id, kind, key, ver, exp = msg
            if deliver_tick <= tick:
                target_edge = edge_by_id.get(target_id)
                if target_edge and target_edge.status == "healthy":
                    if kind == "INVALIDATE":
                        target_edge.invalidate(key)
                    elif kind == "REPLICATE":
                        target_edge.put(key, ver, exp, tick)
            else:
                still_pending.append(msg)
        pending_sync = still_pending

        # 2. Apply failure / recovery transitions
        for ev in events_by_idx.get(tick, []):
            target = edge_by_id.get(ev["edgeId"])
            if target:
                prev = target.status
                target.status = ev["newStatus"]
                if target.status == "down":
                    target.entries.clear()
                events_log.append(
                    {
                        "tick": tick,
                        "edgeId": target.id,
                        "fromStatus": prev,
                        "toStatus": target.status,
                    }
                )

        # 3. Pick key (skewed toward hot keys) and home edge
        k_idx = int(rng.betavariate(0.6, 2.2) * (key_space - 1))
        key = f"K{k_idx}"
        home = edges[tick % len(edges)]
        is_write = rng.random() < write_ratio

        # Route to home if healthy, else fail over to nearest healthy peer edge
        routed = home
        failover_penalty = 0.0
        if routed.status != "healthy":
            healthy_peers = [e for e in edges if e.status == "healthy"]
            if healthy_peers:
                routed = healthy_peers[tick % len(healthy_peers)]
                failover_penalty = 28.0
                cross_region_failovers += 1
            else:
                routed = None

        # Baseline (no edge cache: every request hits origin directly)
        baseline_latencies.append(home.base_rtt_ms + origin_rtt)

        if routed is None:
            # All edges down -> direct origin fallback penalty
            unserved += 1
            lat = origin_rtt + 45.0
            latencies.append(lat)
            origin_requests += 1
        elif is_write:
            new_ver = authoritative_versions.get(key, 1) + 1
            authoritative_versions[key] = new_ver
            origin_requests += 1
            routed.routed_requests += 1
            exp_tick = tick + ttl_ticks
            routed.put(key, new_ver, exp_tick, tick)
            lat = routed.base_rtt_ms + failover_penalty + origin_rtt
            routed.latencies.append(lat)
            latencies.append(lat)

            if rep_mode in ("invalidate_on_write", "async_replicate"):
                kind = "INVALIDATE" if rep_mode == "invalidate_on_write" else "REPLICATE"
                for peer in edges:
                    if peer.id != routed.id and peer.status == "healthy":
                        pending_sync.append((tick + rep_lag, peer.id, kind, key, new_ver, exp_tick))
        else:
            routed.routed_requests += 1
            hit, stale = routed.get(key, tick, authoritative_versions[key])
            if hit:
                edge_hits += 1
                if stale:
                    total_stale += 1
                lat = routed.base_rtt_ms + failover_penalty
            else:
                origin_requests += 1
                routed.put(key, authoritative_versions[key], tick + ttl_ticks, tick)
                lat = routed.base_rtt_ms + failover_penalty + origin_rtt
            routed.latencies.append(lat)
            latencies.append(lat)

        if tick % max(1, num_requests // 30) == 0 or tick == num_requests - 1:
            timeline.append(
                {
                    "requestIndex": tick + 1,
                    "edgeHitRatioPct": round((edge_hits / (tick + 1)) * 100.0, 1),
                    "originTrafficPct": round((origin_requests / (tick + 1)) * 100.0, 1),
                    "latencyMs": round(latencies[-1], 1),
                    "baselineOriginMs": round(baseline_latencies[-1], 1),
                }
            )

    lat_sorted = sorted(latencies)
    p50 = lat_sorted[len(lat_sorted) // 2] if lat_sorted else 0.0
    p95 = lat_sorted[min(len(lat_sorted) - 1, int(0.95 * (len(lat_sorted) - 1)))] if lat_sorted else 0.0
    avg_lat = sum(latencies) / len(latencies) if latencies else 0.0
    avg_base = sum(baseline_latencies) / len(baseline_latencies) if baseline_latencies else 0.0

    return {
        "replicationMode": rep_mode,
        "metrics": {
            "totalRequests": num_requests,
            "edgeHits": edge_hits,
            "edgeHitRatio": edge_hits / num_requests if num_requests else 0.0,
            "originRequests": origin_requests,
            "originTrafficReduction": 1.0 - (origin_requests / num_requests) if num_requests else 0.0,
            "staleReads": total_stale,
            "crossRegionFailovers": cross_region_failovers,
            "allEdgeOutages": unserved,
            "avgLatencyMs": round(avg_lat, 2),
            "p50LatencyMs": round(p50, 2),
            "p95LatencyMs": round(p95, 2),
            "baselineNoEdgeAvgLatencyMs": round(avg_base, 2),
        },
        "edges": [
            {
                "id": e.id,
                "region": e.region,
                "capacity": e.capacity,
                "finalStatus": e.status,
                "routedRequests": e.routed_requests,
                "hits": e.hits,
                "misses": e.misses,
                "staleReads": e.stale_reads,
                "evictions": e.evictions,
                "expirations": e.expirations,
                "avgLatencyMs": round(sum(e.latencies) / len(e.latencies), 2) if e.latencies else 0.0,
            }
            for e in edges
        ],
        "timeline": timeline,
        "eventsLog": events_log,
        "simulationAssumption": "Discrete-tick multi-PoP LRU+TTL edge simulation with origin fallback and configurable replication lag.",
    }
