"""Shared pytest fixtures for RESORA backend integration tests against real resora-engine.jar."""
import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import config  # noqa: E402
from app.engines import java_bridge  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    # Ensure Java 17+ is resolved if default PATH has Java 8 on Windows.
    netbeans_java = Path(r"C:\Program Files\Apache NetBeans\jdk\bin\java.exe")
    if netbeans_java.is_file() and not os.environ.get("RESORA_JAVA_BIN"):
        monkeypatch.setattr(config, "JAVA_BIN", str(netbeans_java))
        java_bridge.java_major_version.cache_clear()

    monkeypatch.setattr(config, "DB_PATH", tmp_path / "test_resora.db")
    with TestClient(app) as c:
        yield c
