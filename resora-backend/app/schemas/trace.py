"""Schemas for Module C: Workload & Request Trace Analyzer."""
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class AnalyzeCsvTextRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    csv_text: str = Field(min_length=1)
    allow_invalid_rows: bool = False
    trace_name: str = Field(default="uploaded-trace.csv", max_length=120)
