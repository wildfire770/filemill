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
# "What FileMill replaces" on the Usage tab (FM-109): jobs people would otherwise need a PDF editor or a picture
# editor for. Conversions are counted on their own.
PDF_TOOLS = ("pages", "split", "protect", "redact", "pdfcompress", "sign", "ocr", "text")
PICTURE_TOOLS = ("crop", "resize", "compress", "clean", "trim", "cutout", "trace", "adjust", "blur")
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
  ms INTEGER,
  via TEXT
);
CREATE INDEX IF NOT EXISTS jobs_ts ON jobs (ts);
CREATE INDEX IF NOT EXISTS jobs_user ON jobs (user, ts);
-- "Report to IT" from the Check area: the verdict someone saw and why, never the message or file itself.
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,
  user TEXT,
  check_id TEXT,
  label TEXT,
  reason TEXT,
  evidence TEXT
);
CREATE INDEX IF NOT EXISTS reports_ts ON reports (ts);
"""
COLUMNS = ("ts", "user", "action", "target", "kinds", "files", "bytes_in", "bytes_out", "status", "result", "error", "ms", "via")


class History:
    def __init__(self, path: Path, days: int) -> None:
        self.path = path
        self.days = days
        self._lock = threading.Lock()
        self._pruned = 0.0
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)
            if "via" not in {r["name"] for r in db.execute("PRAGMA table_info(jobs)")}:
                db.execute("ALTER TABLE jobs ADD COLUMN via TEXT")  # FM-101: which AI assistant ran the job, if one did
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
            db.execute("DELETE FROM reports WHERE ts < ?", (cutoff,))
        self._pruned = time.monotonic()
        return n

    @staticmethod
    def _out(r: sqlite3.Row) -> dict:
        d = dict(r)
        d.pop("id", None)
        d["kinds"] = json.loads(d["kinds"] or "[]")
        return d

    def add_report(self, user: str, check_id: str, label: str, reason: str, evidence: list[str]) -> None:
        ts = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        with self._lock, self._db() as db:
            db.execute("INSERT INTO reports (ts, user, check_id, label, reason, evidence) VALUES (?, ?, ?, ?, ?, ?)",
                       (ts, user, check_id, label, reason, json.dumps(evidence)))

    def reports(self, limit: int = 100) -> list[dict]:
        with self._db() as db:
            rows = db.execute("SELECT ts, user, check_id, label, reason, evidence FROM reports ORDER BY ts DESC, id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) | {"evidence": json.loads(r["evidence"] or "[]")} for r in rows]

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
            rows = db.execute(f"SELECT user, action, target {q} AND result = 'ok'", (since, *JOBS)).fetchall()
            # For the Admin page's charts (mock "FileMill Admin"): jobs a day, the busiest people and hours (UTC).
            per_day = db.execute(f"SELECT substr(ts, 1, 10) AS day, COUNT(*) AS n {q} GROUP BY day ORDER BY day", (since, *JOBS)).fetchall()
            top = db.execute(f"SELECT user, COUNT(*) AS n {q} AND user IS NOT NULL GROUP BY user ORDER BY n DESC LIMIT 10", (since, *JOBS)).fetchall()
            hours = db.execute(f"SELECT CAST(substr(ts, 12, 2) AS INTEGER) AS h, COUNT(*) AS n {q} GROUP BY h", (since, *JOBS)).fetchall()
        groups = {"pdf": lambda r: r["action"] == "combine" or (r["action"] == "tool" and r["target"] in PDF_TOOLS),
                  "picture": lambda r: r["action"] == "tool" and r["target"] in PICTURE_TOOLS,
                  "convert": lambda r: r["action"] == "convert"}
        replaces = {k: {"jobs": sum(1 for r in rows if f(r)), "people": len({r["user"] for r in rows if f(r) and r["user"]})} for k, f in groups.items()}
        return {"days": days, "jobs": total or 0, "failed": failed or 0, "saved_bytes": saved or 0, "people": people or 0,
                "per_tool": [{"action": r["action"], "target": r["target"], "n": r["n"]} for r in per], "replaces": replaces,
                "per_day": [{"day": r["day"], "n": r["n"]} for r in per_day], "people_top": [{"user": r["user"], "n": r["n"]} for r in top],
                "hours_utc": [next((r["n"] for r in hours if r["h"] == h), 0) for h in range(24)]}

    def last(self, action: str, target: str | None = None) -> dict | None:
        """Who last did something, and when (e.g. saved the settings), for "Changed by Alex, 2 days ago"."""
        sql, args = "SELECT user, ts FROM jobs WHERE action = ? AND result = 'ok'", [action]
        if target:
            sql, args = sql + " AND target = ?", [*args, target]
        with self._db() as db:
            r = db.execute(sql + " ORDER BY ts DESC, id DESC LIMIT 1", args).fetchone()
        return {"user": r["user"], "ts": r["ts"]} if r else None
