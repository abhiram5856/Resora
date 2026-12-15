"""Pydantic v2 camelCase schemas for Module B (Intelligent Cache Engine)."""
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel

Algorithm = Literal["FIFO", "LRU", "LFU", "MRU", "RANDOM", "TTL"]
Implementation = Literal["optimized", "reference"]
WorkloadType = Literal["uniform", "zipfian", "recency", "sequential"]
OptimizeObjective = Literal["balanced_knee", "target_hit_ratio", "memory_budget", "max_hit_ratio"]

MAX_REQUESTS = 1_000_000


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    def to_engine(self, command: str) -> dict:
        return {"command": command, **self.model_dump(by_alias=True, exclude_none=True)}


class CacheOperationModel(CamelModel):
    op: Literal["ACCESS", "GET", "PUT", "DELETE"]
    key: str
    value: Optional[int] = None


class SimulateRequest(CamelModel):
    algorithm: Algorithm
    capacity: int = Field(ge=0)
    requests: Optional[list[str]] = Field(default=None, max_length=MAX_REQUESTS)
    operations: Optional[list[CacheOperationModel]] = Field(default=None, max_length=MAX_REQUESTS)
    implementation: Implementation = "optimized"
    include_steps: bool = True
    ttl_ticks: int = Field(default=5, ge=1, le=100_000)
    seed: int = 42
    entry_size_bytes: int = Field(default=128, ge=8, le=1_048_576)

    @model_validator(mode="after")
    def _validate_input_source(self):
        if (self.requests is None) == (self.operations is None):
            raise ValueError("Provide exactly one of 'requests' or 'operations'.")
        return self


class CompareRequest(CamelModel):
    capacity: int = Field(ge=0)
    requests: Optional[list[str]] = Field(default=None, max_length=MAX_REQUESTS)
    operations: Optional[list[CacheOperationModel]] = Field(default=None, max_length=MAX_REQUESTS)
    algorithms: list[Algorithm] = Field(default_factory=lambda: ["FIFO", "LRU", "LFU"], min_length=1)
    implementation: Implementation = "optimized"
    include_steps: bool = True
    ttl_ticks: int = Field(default=5, ge=1, le=100_000)
    seed: int = 42
    entry_size_bytes: int = Field(default=128, ge=8, le=1_048_576)

    @model_validator(mode="after")
    def _validate_input_source(self):
        if (self.requests is None) == (self.operations is None):
            raise ValueError("Provide exactly one of 'requests' or 'operations'.")
        return self


class WorkloadRequest(CamelModel):
    type: WorkloadType
    num_requests: int = Field(ge=0, le=MAX_REQUESTS)
    universe_size: int = Field(ge=1)
    seed: Optional[int] = None
    skew: Optional[float] = Field(default=None, ge=0)
    repeat_probability: Optional[float] = Field(default=None, ge=0, le=1)
    window: Optional[int] = Field(default=None, ge=1)


class SimulateWorkloadRequest(WorkloadRequest):
    capacity: int = Field(ge=0)
    algorithms: list[Algorithm] = Field(default_factory=lambda: ["FIFO", "LRU", "LFU"], min_length=1)
    implementation: Implementation = "optimized"
    ttl_ticks: int = Field(default=5, ge=1, le=100_000)
    entry_size_bytes: int = Field(default=128, ge=8, le=1_048_576)

    def workload_payload(self) -> dict:
        return {
            "command": "workload",
            **self.model_dump(
                by_alias=True,
                exclude_none=True,
                exclude={"capacity", "algorithms", "implementation", "ttl_ticks", "entry_size_bytes"},
            ),
        }


class OptimizeCapacityRequest(CamelModel):
    requests: Optional[list[str]] = Field(default=None, max_length=MAX_REQUESTS)
    workload: Optional[WorkloadRequest] = None
    capacities: list[int] = Field(default_factory=lambda: [5, 10, 25, 50, 100, 250], min_length=1, max_length=30)
    algorithms: list[Algorithm] = Field(default_factory=lambda: ["FIFO", "LRU", "LFU"], min_length=1)
    implementation: Implementation = "optimized"
    entry_size_bytes: int = Field(default=128, ge=8, le=1_048_576)
    objective: OptimizeObjective = "balanced_knee"
    target_hit_ratio: float = Field(default=0.75, ge=0.0, le=1.0)
    max_memory_bytes: Optional[int] = Field(default=None, ge=1)
    ttl_ticks: int = Field(default=5, ge=1, le=100_000)
    seed: int = 42

    @model_validator(mode="after")
    def _validate_caps_and_source(self):
        if any(c < 0 for c in self.capacities):
            raise ValueError("All capacities must be >= 0.")
        if (self.requests is None) == (self.workload is None):
            raise ValueError("Provide exactly one of 'requests' or 'workload'.")
        return self


class BenchmarkRequest(CamelModel):
    datasets: list[Literal["SMALL", "MEDIUM"]] = Field(default_factory=lambda: ["SMALL"], min_length=1)
    workloads: Optional[list[WorkloadType]] = None
    capacity: int = Field(default=100, ge=0)
    universe_size: int = Field(default=1000, ge=1)
    seed: int = 42
    warmup_runs: int = Field(default=5, ge=0, le=20)
    measured_runs: int = Field(default=15, ge=1, le=30)
    memory_runs: int = Field(default=5, ge=0, le=10)
