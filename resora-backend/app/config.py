"""Runtime configuration for the RESORA backend."""
import os
import shlex
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
_ENGINE_DIR = REPO_ROOT / "resora-engine"


def _default_java_bin() -> str:
    env_bin = os.environ.get("RESORA_JAVA_BIN")
    if env_bin:
        return env_bin
    java_home = os.environ.get("JAVA_HOME")
    if java_home:
        candidate = Path(java_home) / "bin" / ("java.exe" if os.name == "nt" else "java")
        if candidate.is_file():
            return str(candidate)
    return "java"


JAR_PATH = Path(os.environ.get("RESORA_JAR", _ENGINE_DIR / "target" / "resora-engine.jar"))
JAVA_BIN = _default_java_bin()
JAVA_OPTS = shlex.split(os.environ.get("RESORA_JAVA_OPTS", ""))
RESULTS_DIR = Path(os.environ.get("RESORA_RESULTS_DIR", _ENGINE_DIR / "results"))
FRONTEND_DIST = Path(os.environ.get("RESORA_FRONTEND_DIST", REPO_ROOT / "resora-frontend" / "dist"))
DB_PATH = Path(os.environ.get("RESORA_DB_PATH", REPO_ROOT / "resora-backend" / "resora.db"))
REDIS_URL = os.environ.get("RESORA_REDIS_URL", "redis://127.0.0.1:6379/0")
REDIS_MAX_MB = int(os.environ.get("RESORA_REDIS_MAX_MB", "0"))

DEFAULT_TIMEOUT = float(os.environ.get("RESORA_TIMEOUT", "30"))
WORKLOAD_TIMEOUT = float(os.environ.get("RESORA_WORKLOAD_TIMEOUT", "90"))
BENCHMARK_TIMEOUT = float(os.environ.get("RESORA_BENCHMARK_TIMEOUT", "180"))
MAX_CONCURRENT_ENGINES = int(os.environ.get("RESORA_MAX_CONCURRENT", "4"))

CORS_ORIGINS = [
    o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()
]
