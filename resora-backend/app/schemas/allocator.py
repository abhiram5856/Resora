"""Pydantic schemas for Module A: Resource Allocation Engine."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class CpuProcessInput(CamelModel):
    id: str = Field(min_length=1, max_length=40)
    arrival_time: int = Field(ge=0, le=10_000)
    burst_time: int = Field(ge=1, le=10_000)
    priority: int = Field(default=1, ge=1, le=100)


class CpuScheduleRequest(CamelModel):
    cpu_cores: int = Field(default=1, ge=1, le=64)
    algorithm: Literal["FCFS", "SJF", "PRIORITY", "ROUND_ROBIN"] = "FCFS"
    quantum: int = Field(default=2, ge=1, le=100)
    aging_interval: int = Field(default=0, ge=0, le=1000)
    processes: list[CpuProcessInput] = Field(min_length=1, max_length=100)


class CpuCompareRequest(CamelModel):
    cpu_cores: int = Field(default=1, ge=1, le=64)
    algorithms: list[Literal["FCFS", "SJF", "PRIORITY", "ROUND_ROBIN"]] = Field(
        default_factory=lambda: ["FCFS", "SJF", "PRIORITY", "ROUND_ROBIN"], min_length=1
    )
    quantum: int = Field(default=2, ge=1, le=100)
    aging_interval: int = Field(default=0, ge=0, le=1000)
    processes: list[CpuProcessInput] = Field(min_length=1, max_length=100)


class MemoryBlockInput(CamelModel):
    id: str = Field(min_length=1, max_length=40)
    size_mb: int = Field(ge=1, le=1_048_576)
    arrival_tick: int = Field(ge=0, le=10_000)
    duration_ticks: int = Field(ge=1, le=10_000)


class MemoryAllocRequest(CamelModel):
    total_memory_mb: int = Field(default=1024, ge=1, le=1_048_576)
    algorithm: Literal["FIRST_FIT", "BEST_FIT"] = "BEST_FIT"
    requests: list[MemoryBlockInput] = Field(min_length=1, max_length=100)


class MemoryCompareRequest(CamelModel):
    total_memory_mb: int = Field(default=1024, ge=1, le=1_048_576)
    requests: list[MemoryBlockInput] = Field(min_length=1, max_length=100)


class ClusterWorkloadInput(CamelModel):
    id: str = Field(min_length=1, max_length=40)
    cpu_demand: float = Field(gt=0, le=1024)
    memory_demand: float = Field(gt=0, le=1_048_576)
    priority: int = Field(default=1, ge=1, le=100)
    weight: float = Field(default=1.0, gt=0, le=100.0)
    arrival_tick: int = Field(ge=0, le=10_000)
    duration_ticks: int = Field(ge=1, le=10_000)


class ClusterAllocRequest(CamelModel):
    cpu_capacity: float = Field(default=8.0, gt=0, le=1024)
    memory_capacity_mb: float = Field(default=16384.0, gt=0, le=1_048_576)
    algorithm: Literal["FCFS", "PRIORITY", "WEIGHTED_FAIR"] = "WEIGHTED_FAIR"
    workloads: list[ClusterWorkloadInput] = Field(min_length=1, max_length=100)


class ClusterCompareRequest(CamelModel):
    cpu_capacity: float = Field(default=8.0, gt=0, le=1024)
    memory_capacity_mb: float = Field(default=16384.0, gt=0, le=1_048_576)
    workloads: list[ClusterWorkloadInput] = Field(min_length=1, max_length=100)
