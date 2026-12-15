"""Tests for Module A (Resource Allocation Engine): CPU, Memory, Cluster."""
import pytest


def test_cpu_fcfs_vs_sjf_textbook_oracle(client):
    procs = [
        {"id": "P1", "arrivalTime": 0, "burstTime": 6, "priority": 1},
        {"id": "P2", "arrivalTime": 0, "burstTime": 2, "priority": 2},
        {"id": "P3", "arrivalTime": 0, "burstTime": 4, "priority": 1},
    ]
    r = client.post(
        "/api/allocator/cpu/compare",
        json={"cpuCores": 1, "algorithms": ["FCFS", "SJF", "ROUND_ROBIN"], "quantum": 2, "processes": procs},
    )
    assert r.status_code == 200
    by_algo = {res["algorithm"]: res for res in r.json()["results"]}

    # FCFS waits: P1=0, P2=6, P3=8 => avg = 14/3
    assert by_algo["FCFS"]["metrics"]["avgWaitingTime"] == pytest.approx(14 / 3, abs=1e-6)
    # SJF order P2(2), P3(4), P1(6) -> waits: P2=0, P3=2, P1=6 => avg = 8/3
    assert by_algo["SJF"]["metrics"]["avgWaitingTime"] == pytest.approx(8 / 3, abs=1e-6)
    assert by_algo["ROUND_ROBIN"]["metrics"]["contextSwitches"] > 0


def test_memory_first_fit_vs_best_fit_fragmentation(client):
    # Allocate A(100), B(50), C(100), D(150); free A(100) and C(100) leaving holes [0..100] and [150..250]
    # Wait: make hole1=100, hole2=60, then request 55 -> First Fit takes hole1(100) leaving 45+60,
    # Best Fit takes hole2(60) preserving the 100 MB hole for a later 90 MB job!
    reqs = [
        {"id": "H1", "sizeMb": 100, "arrivalTick": 0, "durationTicks": 2},
        {"id": "G1", "sizeMb": 50, "arrivalTick": 0, "durationTicks": 20},
        {"id": "H2", "sizeMb": 60, "arrivalTick": 0, "durationTicks": 2},
        {"id": "G2", "sizeMb": 90, "arrivalTick": 0, "durationTicks": 20},
        {"id": "Fit55", "sizeMb": 55, "arrivalTick": 3, "durationTicks": 10},
        {"id": "Big90", "sizeMb": 90, "arrivalTick": 4, "durationTicks": 5},
    ]
    r = client.post("/api/allocator/memory/compare", json={"totalMemoryMb": 300, "requests": reqs})
    assert r.status_code == 200
    by_algo = {res["algorithm"]: res for res in r.json()["results"]}

    assert by_algo["BEST_FIT"]["metrics"]["allocationSuccessRate"] == 1.0
    assert by_algo["FIRST_FIT"]["metrics"]["rejectedCount"] == 1
    assert by_algo["FIRST_FIT"]["rejectedRequests"][0]["cause"] == "external_fragmentation"


def test_cluster_workload_allocation_and_unschedulable(client):
    workloads = [
        {"id": "W-BIG", "cpuDemand": 16, "memoryDemand": 1024, "priority": 5, "weight": 1, "arrivalTick": 0, "durationTicks": 3},
        {"id": "W1", "cpuDemand": 6, "memoryDemand": 4096, "priority": 1, "weight": 1, "arrivalTick": 0, "durationTicks": 5},
        {"id": "W2", "cpuDemand": 6, "memoryDemand": 4096, "priority": 3, "weight": 3, "arrivalTick": 1, "durationTicks": 3},
        {"id": "W3", "cpuDemand": 2, "memoryDemand": 2048, "priority": 2, "weight": 2, "arrivalTick": 1, "durationTicks": 3},
    ]
    r = client.post(
        "/api/allocator/cluster/compare",
        json={"cpuCapacity": 8, "memoryCapacityMb": 8192, "workloads": workloads},
    )
    assert r.status_code == 200
    by_algo = {res["algorithm"]: res for res in r.json()["results"]}
    assert len(by_algo["FCFS"]["unschedulable"]) == 1
    assert by_algo["FCFS"]["metrics"]["contentionTicks"] > 0
    assert by_algo["WEIGHTED_FAIR"]["metrics"]["avgCpuUtilization"] > 0
