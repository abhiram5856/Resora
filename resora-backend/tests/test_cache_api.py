"""Integration tests against real resora-engine.jar and SQLite store."""
import pytest

from app.engines import java_bridge

FACULTY_EX1 = ["A", "B", "A", "C"]
FACULTY_EX2 = ["A", "A", "A", "B", "C", "D"]


def compare(client, requests, capacity=2, **extra):
    r = client.post("/api/cache/compare", json={"capacity": capacity, "requests": requests, **extra})
    assert r.status_code == 200, r.text
    return {res["algorithm"]: res for res in r.json()["results"]}


def evictions(result):
    return [s["evictedKey"] for s in result["steps"] if s["evictedKey"] is not None]


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["ok"] is True
    assert body["jarPresent"] is True
    assert body["javaOk"] is True
    assert body["sqliteOk"] is True
    assert body["modules"]["cacheEngine"] == "active"


def test_health_fails_on_old_java(client, monkeypatch):
    import app.main as main

    monkeypatch.setattr(main, "java_major_version", lambda: 8)
    r = client.get("/health")
    assert r.status_code == 503
    assert r.json()["ok"] is False
    assert r.json()["javaOk"] is False


def test_faculty_traces_and_parity(client):
    ex1 = compare(client, FACULTY_EX1)
    assert evictions(ex1["FIFO"]) == ["A"]
    assert evictions(ex1["LRU"]) == ["B"]

    opt = compare(client, FACULTY_EX2, algorithms=["FIFO", "LRU", "LFU", "MRU", "TTL"], implementation="optimized")
    ref = compare(client, FACULTY_EX2, algorithms=["FIFO", "LRU", "LFU", "MRU", "TTL"], implementation="reference")
    for algo in ("FIFO", "LRU", "LFU", "MRU", "TTL"):
        assert opt[algo]["steps"] == ref[algo]["steps"]
        assert opt[algo]["stats"] == ref[algo]["stats"]


def test_simulate_with_explicit_operations_and_metrics(client):
    ops = [
        {"op": "PUT", "key": "SKU-1", "value": 10},
        {"op": "PUT", "key": "SKU-2", "value": 20},
        {"op": "GET", "key": "SKU-1"},
        {"op": "DELETE", "key": "SKU-2"},
        {"op": "GET", "key": "SKU-2"},
    ]
    r = client.post("/api/cache/simulate", json={"algorithm": "LFU", "capacity": 2, "operations": ops})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["stats"]["hits"] == 1
    assert body["stats"]["misses"] == 1
    assert body["stats"]["deletes"] == 1
    assert body["avgLatencyNs"] >= 0
    assert body["throughputOpsPerSec"] > 0
    assert body["memoryEstimate"]["estimatedBytes"] > 0
    assert "Analytical model" in body["memoryEstimate"]["assumptions"]


def test_extended_policies_mru_random_ttl(client):
    scan = ["A", "B", "C", "D", "A", "B", "C", "D"]
    res = compare(client, scan, capacity=3, algorithms=["LRU", "MRU", "RANDOM", "TTL"], ttlTicks=100, seed=7)
    assert res["LRU"]["stats"]["hits"] == 0
    assert res["MRU"]["stats"]["hits"] > 0
    assert res["RANDOM"]["stats"]["totalRequests"] == 8
    assert res["TTL"]["stats"]["totalRequests"] == 8


def test_simulate_workload_tradeoff_proof(client):
    rec = client.post(
        "/api/cache/simulate-workload",
        json={
            "type": "recency",
            "numRequests": 2000,
            "universeSize": 300,
            "seed": 42,
            "repeatProbability": 0.7,
            "window": 10,
            "capacity": 25,
            "algorithms": ["LRU", "LFU"],
        },
    )
    assert rec.status_code == 200
    rec_map = {x["algorithm"]: x["stats"]["hitRatio"] for x in rec.json()["results"]}
    assert rec_map["LRU"] > rec_map["LFU"]

    zipf = client.post(
        "/api/cache/simulate-workload",
        json={
            "type": "zipfian",
            "numRequests": 3000,
            "universeSize": 300,
            "seed": 42,
            "skew": 1.1,
            "capacity": 25,
            "algorithms": ["LRU", "LFU"],
        },
    )
    assert zipf.status_code == 200
    zipf_map = {x["algorithm"]: x["stats"]["hitRatio"] for x in zipf.json()["results"]}
    assert zipf_map["LFU"] > zipf_map["LRU"]


def test_optimize_capacity_with_workload_and_budget(client):
    r = client.post(
        "/api/cache/optimize-capacity",
        json={
            "workload": {"type": "zipfian", "numRequests": 800, "universeSize": 100, "seed": 42, "skew": 1.0},
            "capacities": [2, 5, 10, 25, 50],
            "algorithms": ["FIFO", "LRU", "LFU"],
            "objective": "balanced_knee",
            "entrySizeBytes": 256,
        },
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["points"]) == 15
    assert body["recommendation"]["algorithm"] in ("FIFO", "LRU", "LFU")
    assert body["recommendation"]["capacity"] in [2, 5, 10, 25, 50]
    assert "256 B/entry" in body["recommendation"]["memoryAssumptions"]


def test_saved_suites_and_path_traversal_guard(client):
    suites = client.get("/api/cache/benchmarks/suites")
    assert suites.status_code == 200
    assert "e1-cap100" in suites.json()["suites"]

    saved = client.get("/api/cache/benchmarks/saved?suite=e1-cap100")
    assert saved.status_code == 200
    assert len(saved.json()["results"]) > 0

    bad = client.get("/api/cache/benchmarks/saved?suite=../secret")
    assert bad.status_code == 400


def test_history_crud(client):
    create = client.post(
        "/api/history",
        json={
            "module": "cache",
            "title": "Zipfian LRU vs LFU",
            "summary": {"winner": "LFU", "hitRatio": 0.64},
            "payload": {"capacity": 25},
        },
    )
    assert create.status_code == 200
    run_id = create.json()["run"]["id"]

    listing = client.get("/api/history?module=cache")
    assert listing.status_code == 200
    assert any(r["id"] == run_id for r in listing.json()["runs"])

    detail = client.get(f"/api/history/{run_id}")
    assert detail.status_code == 200
    assert detail.json()["run"]["payload"]["capacity"] == 25

    csv_export = client.get("/api/history/export.csv")
    assert csv_export.status_code == 200
    assert "text/csv" in csv_export.headers["content-type"]
    assert "Zipfian LRU vs LFU" in csv_export.text

    delete = client.delete(f"/api/history/{run_id}")
    assert delete.status_code == 200
    assert client.get(f"/api/history/{run_id}").status_code == 404


def test_history_workspace_isolation(client):
    alice = {"X-Resora-Workspace": "alice_browser_1"}
    bob = {"X-Resora-Workspace": "bob_browser_2"}

    r_a = client.post(
        "/api/history",
        headers=alice,
        json={"module": "cache", "title": "Alice Run", "summary": {}, "payload": {}},
    )
    r_b = client.post(
        "/api/history",
        headers=bob,
        json={"module": "cache", "title": "Bob Run", "summary": {}, "payload": {}},
    )
    assert r_a.status_code == 200 and r_b.status_code == 200

    assert [r["title"] for r in client.get("/api/history", headers=alice).json()["runs"]] == ["Alice Run"]
    assert [r["title"] for r in client.get("/api/history", headers=bob).json()["runs"]] == ["Bob Run"]
    assert client.get(f"/api/history/{r_b.json()['run']['id']}", headers=alice).status_code == 404

    assert client.delete("/api/history", headers=alice).json()["deletedCount"] == 1
    assert client.get("/api/history", headers=alice).json()["runs"] == []
    assert [r["title"] for r in client.get("/api/history", headers=bob).json()["runs"]] == ["Bob Run"]


@pytest.mark.parametrize(
    "payload",
    [
        {"algorithm": "LRU", "capacity": 2},
        {"algorithm": "LRU", "capacity": 2, "requests": ["A"], "operations": [{"op": "GET", "key": "A"}]},
        {"algorithm": "LRU", "capacity": -1, "requests": ["A"]},
        {"algorithm": "BAD", "capacity": 2, "requests": ["A"]},
    ],
)
def test_validation_returns_422(client, payload):
    r = client.post("/api/cache/simulate", json=payload)
    assert r.status_code == 422
    assert r.json()["ok"] is False


def test_step_cap_and_random_reference_return_400(client):
    r1 = client.post(
        "/api/cache/simulate",
        json={"algorithm": "LRU", "capacity": 5, "requests": ["A"] * 50_001, "includeSteps": True},
    )
    assert r1.status_code == 400

    r2 = client.post(
        "/api/cache/simulate",
        json={"algorithm": "RANDOM", "implementation": "reference", "capacity": 5, "requests": ["A"]},
    )
    assert r2.status_code == 400
    assert java_bridge.parse_java_major('openjdk version "25.0.1"') == 25
