"""Pydantic schemas for Module E: Capacity Planning & Optimization."""
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

ScenarioId = Literal[
    "normal_traffic",
    "traffic_spike",
    "gradual_growth",
    "resource_shortage",
    "high_memory_demand",
    "uneven_distribution",
    "sudden_server_failure",
]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class CostLatencyAssumptions(CamelModel):
    cost_per_cpu_core_hr: float = Field(default=0.045, gt=0.0, le=100.0)
    cost_per_gb_ram_hr: float = Field(default=0.008, gt=0.0, le=100.0)
    cost_per_gb_cache_hr: float = Field(default=0.015, gt=0.0, le=100.0)
    cache_hit_latency_ms: float = Field(default=1.5, ge=0.1, le=500.0)
    origin_miss_latency_ms: float = Field(default=45.0, ge=1.0, le=5000.0)
    cpu_per_origin_req: float = Field(default=0.025, gt=0.0001, le=10.0)
    ram_mb_per_concurrent_req: float = Field(default=24.0, gt=0.1, le=10_000.0)
    entry_size_bytes: int = Field(default=1024, ge=16, le=1_048_576)


class CapacityPlanRequest(CamelModel):
    scenario: ScenarioId = "normal_traffic"
    workload_type: Literal["zipfian", "recency", "uniform", "sequential"] = "zipfian"
    universe_size: int = Field(default=500, ge=10, le=10_000)
    custom_requests: Optional[list[str]] = Field(default=None, max_length=50_000)
    base_rps: float = Field(default=180.0, ge=1.0, le=50_000.0)
    server_count: int = Field(default=3, ge=1, le=64)
    cpu_cores_per_server: float = Field(default=4.0, ge=0.5, le=256.0)
    memory_gb_per_server: float = Field(default=8.0, ge=0.5, le=2048.0)
    cache_policy: Literal["FIFO", "LRU", "LFU"] = "LRU"
    cache_capacity_slots: int = Field(default=80, ge=0, le=5000)
    lb_algorithm: Literal[
        "ROUND_ROBIN",
        "WEIGHTED_ROUND_ROBIN",
        "LEAST_CONNECTIONS",
        "RANDOM",
        "LEAST_RESPONSE_TIME",
        "IP_HASH",
    ] = "LEAST_CONNECTIONS"
    allocation_strategy: Literal["FCFS", "PRIORITY", "WEIGHTED_FAIR"] = "WEIGHTED_FAIR"
    assumptions: CostLatencyAssumptions = Field(default_factory=CostLatencyAssumptions)
