"""Tests for Distributed Systems Lab: Edge PoP caching, replication stale-read reduction & failover."""


def test_replication_reduces_stale_reads_and_edge_cache_cuts_origin_traffic(client):
    edges = [
        {"id": "edge-us", "region": "us-east", "cacheCapacity": 20, "baseRttMs": 12},
        {"id": "edge-eu", "region": "eu-west", "cacheCapacity": 20, "baseRttMs": 15},
    ]
    base = {
        "edges": edges,
        "originRttMs": 90,
        "ttlTicks": 100,
        "replicationLagTicks": 0,
        "numRequests": 300,
        "writeRatio": 0.25,
        "keyUniverse": 15,
        "seed": 7,
    }
    no_rep = client.post("/api/distributed/simulate", json={**base, "replicationMode": "none"})
    inv_rep = client.post("/api/distributed/simulate", json={**base, "replicationMode": "invalidate_on_write"})
    assert no_rep.status_code == 200 and inv_rep.status_code == 200

    nr_m = no_rep.json()["metrics"]
    ir_m = inv_rep.json()["metrics"]
    assert nr_m["staleReads"] > ir_m["staleReads"]
    assert ir_m["staleReads"] == 0
    assert ir_m["avgLatencyMs"] < ir_m["baselineNoEdgeAvgLatencyMs"]
    assert ir_m["originTrafficReduction"] > 0.2


def test_edge_failure_triggers_cross_region_failover(client):
    edges = [
        {"id": "edge-us", "region": "us-east", "cacheCapacity": 15, "baseRttMs": 12},
        {"id": "edge-eu", "region": "eu-west", "cacheCapacity": 15, "baseRttMs": 14},
    ]
    r = client.post(
        "/api/distributed/simulate",
        json={
            "edges": edges,
            "numRequests": 100,
            "failureEvents": [
                {"atRequestIndex": 20, "edgeId": "edge-eu", "newStatus": "down"},
                {"atRequestIndex": 60, "edgeId": "edge-eu", "newStatus": "healthy"},
            ],
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["metrics"]["crossRegionFailovers"] > 0
    assert len(body["eventsLog"]) == 2
