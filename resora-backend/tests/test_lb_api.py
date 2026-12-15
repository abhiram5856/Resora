"""Tests for Module D: Load Balancing & Traffic Distribution Lab."""


def test_weighted_round_robin_proportions(client):
    servers = [
        {"id": "S1", "capacity": 100, "weight": 3, "baseLatencyMs": 20, "latencyPenaltyPerConnMs": 2},
        {"id": "S2", "capacity": 100, "weight": 1, "baseLatencyMs": 20, "latencyPenaltyPerConnMs": 2},
    ]
    r = client.post(
        "/api/lb/simulate",
        json={"algorithm": "WEIGHTED_ROUND_ROBIN", "servers": servers, "numRequests": 100, "rpsPerTick": 5},
    )
    assert r.status_code == 200
    by_id = {s["id"]: s for s in r.json()["servers"]}
    assert by_id["S1"]["assignedRequests"] == 75
    assert by_id["S2"]["assignedRequests"] == 25


def test_least_connections_avoids_saturated_small_node_unlike_rr(client):
    servers = [
        {"id": "S-TINY", "capacity": 2, "weight": 1, "baseLatencyMs": 20, "latencyPenaltyPerConnMs": 5},
        {"id": "S-LARGE", "capacity": 40, "weight": 1, "baseLatencyMs": 20, "latencyPenaltyPerConnMs": 2},
    ]
    r = client.post(
        "/api/lb/compare",
        json={
            "algorithmA": "ROUND_ROBIN",
            "algorithmB": "LEAST_CONNECTIONS",
            "servers": servers,
            "numRequests": 120,
            "rpsPerTick": 10,
            "baseDurationTicks": 3,
            "durationJitter": 0,
        },
    )
    assert r.status_code == 200
    res = {x["algorithm"]: x for x in r.json()["results"]}
    assert res["ROUND_ROBIN"]["metrics"]["failedRequests"] > res["LEAST_CONNECTIONS"]["metrics"]["failedRequests"]


def test_ip_hash_deterministic_affinity_and_failover_recovery(client):
    servers = [
        {"id": "S1", "capacity": 50, "weight": 1, "baseLatencyMs": 15},
        {"id": "S2", "capacity": 50, "weight": 1, "baseLatencyMs": 15},
        {"id": "S3", "capacity": 50, "weight": 1, "baseLatencyMs": 15},
    ]
    events = [
        {"atRequestIndex": 30, "serverId": "S2", "newStatus": "down"},
        {"atRequestIndex": 60, "serverId": "S2", "newStatus": "healthy"},
    ]
    r = client.post(
        "/api/lb/simulate",
        json={
            "algorithm": "IP_HASH",
            "servers": servers,
            "numRequests": 90,
            "rpsPerTick": 5,
            "customClientIps": ["192.168.1.10"],
            "failureEvents": events,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert len(body["eventsLog"]) == 2
    assert body["eventsLog"][0]["toStatus"] == "down"
    assert body["eventsLog"][1]["toStatus"] == "healthy"
    assert body["metrics"]["succeededRequests"] + body["metrics"]["failedRequests"] == 90


def test_least_response_time_and_random_supported(client):
    servers = [
        {"id": "FAST", "capacity": 50, "weight": 1, "baseLatencyMs": 10},
        {"id": "SLOW", "capacity": 50, "weight": 1, "baseLatencyMs": 120},
    ]
    r = client.post(
        "/api/lb/compare",
        json={"algorithmA": "RANDOM", "algorithmB": "LEAST_RESPONSE_TIME", "servers": servers, "numRequests": 100},
    )
    assert r.status_code == 200
    res = {x["algorithm"]: x for x in r.json()["results"]}
    fast_assigned = next(s["assignedRequests"] for s in res["LEAST_RESPONSE_TIME"]["servers"] if s["id"] == "FAST")
    assert fast_assigned > 70
