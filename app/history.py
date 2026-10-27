"""Job history for "Your recent jobs" and the admin Usage and Audit log views (FM-099).

The same fields as the audit log (app/audit.py), kept in a small SQLite file so people and admins can look back:
never file names, file contents or passwords. Only kept while sign-in is on (there's no "who" without it), and
pruned after FILEMILL_HISTORY_DAYS. Contract in docs/api.md."""
import csv
import io
import json
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

# What counts as a job in "Your recent jobs" and Usage; previews, page pictures and sign-ins are only in the audit log.
JOBS = ("convert", "tool", "combine")
SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  user TEXT,
  action TEXT,
  target TEXT,
  kinds TEXT,
  files INTEGER,
  bytes_in INTEGER,
  bytes_out INTEGER,
  status INTEGER,
  result TEXT,
  error TEXT,
  ms INTEGER
);
CREATE INDEX IF NOT EXISTS jobs_ts ON jobs (ts);
CREATE INDEX IF NOT EXISTS jobs_user ON jobs (user, ts);
"""
COLUMNS = ("ts", "user", "action", "target", "kinds", "files", "bytes_in", "bytes_out", "status", "result", "error", "ms")


class History:
    def __init__(self, path: Path, days: int) -> None:
        self.path = path
        self.days = days
        self._lock = threading.Lock()
        self._pruned = 0.0
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)
        self.prune()

    def _db(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        return db

    def add(self, rec: dict) -> None:
        if not rec.get("action"):
            return
        row = {**rec, "kinds": json.dumps(rec.get("kinds") or [])}
        with self._lock, self._db() as db:
            db.execute(f"INSERT INTO jobs ({', '.join(COLUMNS)}) VALUES ({', '.join('?' * len(COLUMNS))})", [row.get(c) for c in COLUMNS])
        if time.monotonic() - self._pruned > 3600:
            self.prune()

    def prune(self) -> int:
        cutoff = (datetime.now(timezone.utc) - timedelta(days=self.days)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        with self._lock, self._db() as db:
            n = db.execute("DELETE FROM jobs WHERE ts < ?", (cutoff,)).rowcount
        self._pruned = time.monotonic()
        return n

    @staticmethod
    def _out(r: sqlite3.Row) -> dict:
        d = dict(r)
        d.pop("id", None)
        d["kinds"] = json.loads(d["kinds"] or "[]")
        return d

    def mine(self, user: str, limit: int = 20) -> list[dict]:
        with self._db() as db:
            rows = db.execute(f"SELECT * FROM jobs WHERE user = ? AND action IN ({', '.join('?' * len(JOBS))}) ORDER BY ts DESC, id DESC LIMIT ?",
                              (user, *JOBS, limit)).fetchall()
        return [self._out(r) for r in rows]

    def audit(self, problems: bool = False, limit: int = 200) -> list[dict]:
        where = "WHERE result = 'error'" if problems else ""
        with self._db() as db:
            rows = db.execute(f"SELECT * FROM jobs {where} ORDER BY ts DESC, id DESC LIMIT ?", (limit,)).fetchall()
        return [self._out(r) for r in rows]

    def audit_csv(self, problems: bool = False) -> str:
        buf = io.StringIO()
        w = csv.writer(buf)
        w.writerow(COLUMNS)
        for r in self.audit(problems, limit=100_000):
            w.writerow([" ".join(r["kinds"]) if c == "kinds" else r[c] for c in COLUMNS])
        return buf.getvalue()

    def usage(self, days: int) -> dict:
        since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        q = f"FROM jobs WHERE ts >= ? AND action IN ({', '.join('?' * len(JOBS))})"
        with self._db() as db:
            total, failed, saved, people = db.execute(
                f"SELECT COUNT(*), SUM(result = 'error'), SUM(MAX(0, bytes_in - COALESCE(bytes_out, bytes_in))), COUNT(DISTINCT user) {q}",
                (since, *JOBS)).fetchone()
            per = db.execute(f"SELECT action, target, COUNT(*) AS n {q} AND result = 'ok' GROUP BY action, target ORDER BY n DESC",
                             (since, *JOBS)).fetchall()
        return {"days": days, "jobs": total or 0, "failed": failed or 0, "saved_bytes": saved or 0, "people": people or 0,
                "per_tool": [{"action": r["action"], "target": r["target"], "n": r["n"]} for r in per]}
