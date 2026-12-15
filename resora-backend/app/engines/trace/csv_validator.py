"""Strict CSV trace parser and validator. Never silently discards malformed rows."""
import csv
import io
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

MAX_CSV_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_CSV_ROWS = 250_000
MAX_REPORTED_ERRORS = 100
VALID_OPS = {"GET", "PUT", "DELETE", "ACCESS"}


@dataclass(frozen=True)
class TraceRecord:
    timestamp: float
    key: str
    size_bytes: int | None
    operation: str
    client_id: str | None


@dataclass(frozen=True)
class RowDiagnostic:
    line_number: int
    raw_row: str
    category: str
    reason: str


@dataclass
class ParsedCsvResult:
    valid: bool
    total_rows: int
    valid_rows: int
    invalid_rows: int
    errors: list[RowDiagnostic]
    truncated_errors: int
    detected_columns: list[str]
    records: list[TraceRecord]

    def validation_report(self) -> dict[str, Any]:
        return {
            "valid": self.valid,
            "totalRows": self.total_rows,
            "validRows": self.valid_rows,
            "invalidRows": self.invalid_rows,
            "truncatedErrors": self.truncated_errors,
            "detectedColumns": self.detected_columns,
            "errors": [
                {
                    "lineNumber": e.line_number,
                    "rawRow": e.raw_row,
                    "category": e.category,
                    "reason": e.reason,
                }
                for e in self.errors
            ],
        }


def parse_timestamp(raw: str) -> float:
    s = raw.strip()
    if not s:
        raise ValueError("empty timestamp")
    try:
        val = float(s)
        if val < 0 or val != val:  # NaN or negative
            raise ValueError("timestamp must be a non-negative number")
        # Heuristic: values >= 1e12 are likely milliseconds -> convert to seconds
        return val / 1000.0 if val >= 1e12 else val
    except ValueError:
        pass

    normalized = s.replace("Z", "+00:00")
    dt = datetime.fromisoformat(normalized)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.timestamp()


def parse_and_validate_csv(csv_text: str) -> ParsedCsvResult:
    raw_bytes = csv_text.encode("utf-8", errors="replace")
    if len(raw_bytes) > MAX_CSV_BYTES:
        raise ValueError(f"CSV exceeds maximum allowed size of {MAX_CSV_BYTES // (1024 * 1024)} MB.")
    if not csv_text.strip():
        raise ValueError("CSV input is empty.")

    reader = csv.reader(io.StringIO(csv_text))
    try:
        raw_header = next(reader)
    except StopIteration:
        raise ValueError("CSV input has no header row.")

    headers = [h.strip().lower() for h in raw_header]
    if len(headers) != len(set(headers)):
        raise ValueError("CSV header contains duplicate column names.")
    if "timestamp" not in headers or "key" not in headers:
        raise ValueError("CSV header must include required columns 'timestamp' and 'key'.")

    idx_ts = headers.index("timestamp")
    idx_key = headers.index("key")
    idx_size = headers.index("size_bytes") if "size_bytes" in headers else None
    idx_op = headers.index("operation") if "operation" in headers else None
    idx_client = headers.index("client_id") if "client_id" in headers else None

    expected_cols = len(headers)
    records: list[TraceRecord] = []
    errors: list[RowDiagnostic] = []
    total_rows = 0
    invalid_rows = 0
    truncated_errors = 0

    def record_error(line_no: int, row: list[str], category: str, reason: str) -> None:
        nonlocal invalid_rows, truncated_errors
        invalid_rows += 1
        if len(errors) < MAX_REPORTED_ERRORS:
            raw_joined = ",".join(row)[:160]
            errors.append(RowDiagnostic(line_no, raw_joined, category, reason))
        else:
            truncated_errors += 1

    for line_no, row in enumerate(reader, start=2):
        total_rows += 1
        if total_rows > MAX_CSV_ROWS:
            raise ValueError(f"CSV exceeds maximum row limit of {MAX_CSV_ROWS:,} rows.")

        if not row or all(cell.strip() == "" for cell in row):
            record_error(line_no, row, "empty_row", "Blank row encountered.")
            continue

        if len(row) != expected_cols:
            record_error(
                line_no,
                row,
                "column_count",
                f"Expected {expected_cols} columns, found {len(row)}.",
            )
            continue

        raw_ts = row[idx_ts].strip()
        try:
            ts = parse_timestamp(raw_ts)
        except Exception:
            record_error(line_no, row, "invalid_timestamp", f"Unparseable timestamp '{raw_ts[:40]}'.")
            continue

        key = row[idx_key].strip()
        if not key:
            record_error(line_no, row, "missing_key", "Request key is empty.")
            continue

        size_val: int | None = None
        if idx_size is not None and row[idx_size].strip() != "":
            try:
                size_val = int(row[idx_size].strip())
                if size_val < 0:
                    raise ValueError("negative")
            except ValueError:
                record_error(
                    line_no,
                    row,
                    "invalid_size",
                    f"size_bytes must be a non-negative integer, got '{row[idx_size].strip()[:30]}'.",
                )
                continue

        op_val = "ACCESS"
        if idx_op is not None and row[idx_op].strip() != "":
            op_candidate = row[idx_op].strip().upper()
            if op_candidate not in VALID_OPS:
                record_error(
                    line_no,
                    row,
                    "invalid_operation",
                    f"Unsupported operation '{op_candidate}' (expected GET, PUT, DELETE, or ACCESS).",
                )
                continue
            op_val = op_candidate

        client_val: str | None = None
        if idx_client is not None and row[idx_client].strip() != "":
            client_val = row[idx_client].strip()

        records.append(TraceRecord(ts, key, size_val, op_val, client_val))

    if total_rows == 0:
        raise ValueError("CSV contains a header row but 0 data rows.")

    return ParsedCsvResult(
        valid=(invalid_rows == 0),
        total_rows=total_rows,
        valid_rows=len(records),
        invalid_rows=invalid_rows,
        errors=errors,
        truncated_errors=truncated_errors,
        detected_columns=headers,
        records=records,
    )
