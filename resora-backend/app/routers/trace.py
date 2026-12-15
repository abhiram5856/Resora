"""Module C router: Request Trace Analyzer (CSV validation, locality, reuse distance)."""
import random

from fastapi import APIRouter, File, Form, UploadFile

from ..engines.java_bridge import ResoraEngineError
from ..engines.trace.analyzer import analyze_trace
from ..engines.trace.csv_validator import MAX_CSV_BYTES, parse_and_validate_csv
from ..schemas.trace import AnalyzeCsvTextRequest

router = APIRouter(prefix="/api/traces", tags=["Module C: Trace Analyzer"])


def _build_sample_csv(kind: str) -> tuple[str, str]:
    rng = random.Random(42)
    lines = ["timestamp,key,size_bytes,operation,client_id"]
    if kind == "zipf_burst":
        hot = ["SKU-HOT-1", "SKU-HOT-2", "SKU-HOT-3"]
        for i in range(250):
            ts = f"2026-06-01T10:{i // 60:02d}:{i % 60:02d}Z"
            roll = rng.random()
            if roll < 0.55:
                key = rng.choice(hot)
            elif roll < 0.85:
                key = f"SKU-WARM-{rng.randint(1, 18)}"
            else:
                key = f"SKU-TAIL-{rng.randint(1, 60)}"
            client = f"10.0.1.{rng.randint(1, 15)}"
            lines.append(f"{ts},{key},{rng.choice([256, 512, 1024])},GET,{client}")
        return "ecommerce_zipf_burst.csv", "\n".join(lines)

    if kind == "malformed_demo":
        lines.extend(
            [
                "2026-06-01T10:00:00Z,SKU-1,256,GET,c1",
                "bad-timestamp,SKU-2,256,GET,c2",
                "2026-06-01T10:00:02Z,,256,GET,c1",
                "2026-06-01T10:00:03Z,SKU-1,-50,GET,c3",
                "2026-06-01T10:00:04Z,SKU-3,512,BADOP,c4",
                "2026-06-01T10:00:05Z,SKU-1,256,GET,c1",
            ]
        )
        return "malformed_demo.csv", "\n".join(lines)

    # sequential_scan
    for i in range(120):
        ts = f"2026-06-01T11:{i // 60:02d}:{i % 60:02d}Z"
        lines.append(f"{ts},ITEM-{i:04d},512,GET,10.0.2.{(i % 6) + 1}")
    return "sequential_scan.csv", "\n".join(lines)


@router.get("/samples")
async def get_sample_trace(kind: str = "zipf_burst"):
    filename, csv_text = _build_sample_csv(kind)
    return {"ok": True, "filename": filename, "csvText": csv_text}


def _evaluate_csv(csv_text: str, allow_invalid_rows: bool, trace_name: str) -> dict:
    try:
        parsed = parse_and_validate_csv(csv_text)
    except ValueError as exc:
        raise ResoraEngineError(str(exc), 400) from exc

    report = parsed.validation_report()

    if parsed.valid_rows == 0:
        return {
            "ok": True,
            "traceName": trace_name,
            "status": "rejected_no_valid_rows",
            "validation": report,
            "analysis": None,
        }

    if not parsed.valid and not allow_invalid_rows:
        return {
            "ok": True,
            "traceName": trace_name,
            "status": "validation_failed",
            "validation": report,
            "analysis": None,
        }

    analysis = analyze_trace(parsed)
    return {
        "ok": True,
        "traceName": trace_name,
        "status": "analyzed_with_warnings" if not parsed.valid else "analyzed",
        "validation": report,
        "analysis": analysis,
    }


@router.post("/analyze-csv")
async def analyze_csv_text(req: AnalyzeCsvTextRequest):
    return _evaluate_csv(req.csv_text, req.allow_invalid_rows, req.trace_name)


@router.post("/analyze-file")
async def analyze_csv_file(
    file: UploadFile = File(...),
    allow_invalid_rows: bool = Form(False),
):
    raw = await file.read(MAX_CSV_BYTES + 1)
    if len(raw) > MAX_CSV_BYTES:
        raise ResoraEngineError(
            f"Uploaded file exceeds maximum allowed size of {MAX_CSV_BYTES // (1024 * 1024)} MB.",
            400,
        )
    try:
        csv_text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ResoraEngineError("CSV file must be valid UTF-8 text.", 400) from exc

    return _evaluate_csv(csv_text, allow_invalid_rows, file.filename or "uploaded.csv")
