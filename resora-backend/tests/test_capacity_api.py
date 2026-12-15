"""Tests for Module E: Integrated Capacity Planning & Optimization."""


def test_capacity_scenarios_and_bottleneck_detection(client):
    sc = client.get("/api/capacity/scenarios")
    assert sc.status_code == 200
    assert len(sc.json()["scenarios"]) == 7

    # High traffic spike with constrained nodes should identify CPU bottleneck & scale-out alternative
    r = client.post(
        "/api/capacity/plan",
        json={
            "scenario": "traffic_spike",
            "workloadType": "zipfian",
            "universeSize": 500,
            "baseRps": 280,
            "serverCount": 2,
            "cpuCoresPerServer": 2.0,
            "memoryGbPerServer": 8.0,
            "cachePolicy": "LRU",
            "cacheCapacitySlots": 50,
            "lbAlgorithm": "LEAST_CONNECTIONS",
            "allocationStrategy": "WEIGHTED_FAIR",
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["baseline"]["summary"]["shortagePeriods"] > 0
    assert "CPU" in body["primaryBottleneck"]
    assert len(body["alternatives"]) == 4
    assert "NOT actual cloud-provider billing" in body["costDisclaimer"]


def test_high_memory_demand_identifies_ram_bottleneck(client):
    r = client.post(
        "/api/capacity/plan",
        json={
            "scenario": "high_memory_demand",
            "baseRps": 400,
            "serverCount": 2,
            "cpuCoresPerServer": 32.0,
            "memoryGbPerServer": 1.0,
            "cachePolicy": "LFU",
            "cacheCapacitySlots": 20,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert "Memory" in body["primaryBottleneck"]
    assert body["baseline"]["summary"]["peakNodeRamPct"] > 100.0
