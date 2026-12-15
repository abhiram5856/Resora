"""Tests for Module C (Trace Analyzer) including Fenwick vs brute-force oracle & Mattson LRU check."""
import pytest

from app.engines.trace.reuse_distance import compute_reuse_distances


def brute_force_reuse(keys: list[str]) -> list[int | None]:
    last: dict[str, int] = {}
    out: list[int | None] = []
    for i, k in enumerate(keys):
        if k not in last:
            out.append(None)
        else:
            out.append(len(set(keys[last[k] + 1 : i])))
        last[k] = i
    return out


def test_fenwick_reuse_distance_matches_brute_force():
    seq = ["A", "B", "C", "A", "B", "D", "A", "A", "C", "E", "B", "D"]
    assert compute_reuse_distances(seq) == brute_force_reuse(seq)


def test_mattson_lru_curve_matches_real_java_lru(client):
    sample = client.get("/api/traces/samples?kind=zipf_burst").json()["csvText"]
    analyzed = client.post("/api/traces/analyze-csv", json={"csvText": sample})
    assert analyzed.status_code == 200
    body = analyzed.json()
    assert body["status"] == "analyzed"

    keys = body["analysis"]["replay"]["keys"]
    lru_curve = body["analysis"]["reuseDistance"]["lruEffectivenessCurve"]
    for point in lru_curve[:4]:
        cap = point["capacity"]
        sim = client.post(
            "/api/cache/simulate",
            json={"algorithm": "LRU", "capacity": cap, "requests": keys, "includeSteps": False},
        )
        assert sim.status_code == 200
        assert sim.json()["stats"]["hitRatio"] == pytest.approx(point["estimatedHitRatio"], abs=1e-9)


def test_strict_csv_never_silently_discards_invalid_rows(client):
    malformed = client.get("/api/traces/samples?kind=malformed_demo").json()["csvText"]

    strict = client.post(
        "/api/traces/analyze-csv",
        json={"csvText": malformed, "allowInvalidRows": False},
    )
    assert strict.status_code == 200
    s_body = strict.json()
    assert s_body["status"] == "validation_failed"
    assert s_body["analysis"] is None
    assert s_body["validation"]["validRows"] == 2
    assert s_body["validation"]["invalidRows"] == 4
    line_nums = [e["lineNumber"] for e in s_body["validation"]["errors"]]
    assert line_nums == [3, 4, 5, 6]

    opt_in = client.post(
        "/api/traces/analyze-csv",
        json={"csvText": malformed, "allowInvalidRows": True},
    )
    assert opt_in.status_code == 200
    o_body = opt_in.json()
    assert o_body["status"] == "analyzed_with_warnings"
    assert o_body["validation"]["invalidRows"] == 4
    assert o_body["analysis"]["summary"]["totalRequests"] == 2


def test_file_upload_and_missing_headers_rejected(client):
    bad = client.post("/api/traces/analyze-csv", json={"csvText": "foo,bar\n1,2\n"})
    assert bad.status_code == 400

    upload = client.post(
        "/api/traces/analyze-file",
        files={"file": ("trace.csv", b"timestamp,key\n100,A\n101,B\n102,A\n", "text/csv")},
    )
    assert upload.status_code == 200
    body = upload.json()
    assert body["analysis"]["summary"]["totalRequests"] == 3
    assert body["analysis"]["summary"]["uniqueKeys"] == 2
