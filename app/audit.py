"""Audit log (FM-098) and usage metrics (FM-072). One record per API job: what was done, how big and how it went.
Never file names, file contents or anything typed into a file. Contract in docs/operations.md."""
import json
import logging
import sys
import threading
import time
from collections import Counter
from datetime import datetime, timezone

log = logging.getLogger("filemill.audit")


def configure(enabled: bool) -> None:
    """JSON lines on stdout, so any log stack (docker logs, Loki, Splunk, Event Hub…) can collect them."""
    log.handlers.clear()
    log.propagate = False
    if enabled:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter("%(message)s"))
        log.addHandler(handler)
        log.setLevel(logging.INFO)
    else:
        log.setLevel(logging.CRITICAL + 1)


def new_record(rid: str, user: str | None) -> dict:
    return {"rid": rid, "user": user, "action": None, "target": None, "kinds": [], "files": 0, "bytes_in": 0, "bytes_out": None}


def finish(rec: dict, status: int, started: float) -> dict:
    if rec.get("error"):
        rec["error"] = rec["error"][:200]
    rec.update(
        ts=datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        status=status,
        result="ok" if status < 400 else "error",
        ms=round((time.perf_counter() - started) * 1000),
    )
    log.info(json.dumps({k: v for k, v in rec.items() if v is not None and v != []}, separators=(",", ":")))
    return rec


class Metrics:
    """In-memory counters for this process, shown at GET /api/metrics in Prometheus text format."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started = time.time()
        self.jobs: Counter = Counter()      # (action, target, result)
        self.kinds: Counter = Counter()     # input file kind
        self.errors: Counter = Counter()    # (action, status)
        self.bytes_in = self.bytes_out = self.bytes_saved = 0
        self.seconds = 0.0

    def record(self, rec: dict) -> None:
        if not rec.get("action"):
            return
        with self._lock:
            self.jobs[(rec["action"], rec.get("target") or "", rec["result"])] += 1
            self.kinds.update(rec["kinds"])
            if rec["result"] == "error":
                self.errors[(rec["action"], str(rec["status"]))] += 1
            self.bytes_in += rec["bytes_in"]
            if rec.get("bytes_out") is not None:
                self.bytes_out += rec["bytes_out"]
                self.bytes_saved += max(0, rec["bytes_in"] - rec["bytes_out"])
            self.seconds += rec["ms"] / 1000

    def render(self) -> str:
        def lbl(**kv: str) -> str:
            return "{" + ",".join(f'{k}="{v}"' for k, v in kv.items()) + "}"

        with self._lock:
            out = [
                "# HELP filemill_jobs_total Jobs handled, by action (convert, tool, combine, preview, thumbs), target (format or tool) and result.",
                "# TYPE filemill_jobs_total counter",
                *(f"filemill_jobs_total{lbl(action=a, target=t, result=r)} {n}" for (a, t, r), n in sorted(self.jobs.items())),
                "# HELP filemill_errors_total Failed jobs by action and HTTP status.",
                "# TYPE filemill_errors_total counter",
                *(f"filemill_errors_total{lbl(action=a, status=s)} {n}" for (a, s), n in sorted(self.errors.items())),
                "# HELP filemill_input_files_total Uploaded files by detected type.",
                "# TYPE filemill_input_files_total counter",
                *(f"filemill_input_files_total{lbl(kind=k)} {n}" for k, n in sorted(self.kinds.items())),
                "# HELP filemill_bytes_in_total Bytes uploaded.",
                "# TYPE filemill_bytes_in_total counter",
                f"filemill_bytes_in_total {self.bytes_in}",
                "# HELP filemill_bytes_out_total Bytes returned as results.",
                "# TYPE filemill_bytes_out_total counter",
                f"filemill_bytes_out_total {self.bytes_out}",
                "# HELP filemill_bytes_saved_total Bytes saved by jobs whose result was smaller than the upload.",
                "# TYPE filemill_bytes_saved_total counter",
                f"filemill_bytes_saved_total {self.bytes_saved}",
                "# HELP filemill_job_seconds_total Time spent handling jobs.",
                "# TYPE filemill_job_seconds_total counter",
                f"filemill_job_seconds_total {self.seconds:.3f}",
                "# HELP filemill_start_time_seconds When this process started (Unix time).",
                "# TYPE filemill_start_time_seconds gauge",
                f"filemill_start_time_seconds {self.started:.0f}",
            ]
        return "\n".join(out) + "\n"
