"""Access keys for AI assistants (FM-101): each person makes their own, and an assistant uses one to reach /mcp as them.

Only a SHA-256 of each key is kept (keys are 32 random characters, so a slow hash adds nothing), plus the last four
characters so people can tell keys apart. Kept in a small SQLite file next to the job history. Turning AI assistants
off (admin Settings) doesn't delete keys; they just stop working until it's turned back on."""
import hashlib
import secrets
import sqlite3
import string
import threading
from datetime import datetime, timezone
from pathlib import Path

PREFIX = "fm_"
ALPHABET = string.ascii_letters + string.digits
MAX_KEYS_PER_PERSON = 10
SCHEMA = """
CREATE TABLE IF NOT EXISTS keys (
  id INTEGER PRIMARY KEY,
  user TEXT NOT NULL,
  name TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  tail TEXT NOT NULL,
  created TEXT NOT NULL,
  last_used TEXT
);
CREATE INDEX IF NOT EXISTS keys_user ON keys (user);
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class Keys:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)

    def _db(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        return db

    @staticmethod
    def _out(r: sqlite3.Row, with_user: bool = False) -> dict:
        d = {"id": r["id"], "name": r["name"], "tail": r["tail"], "created": r["created"], "last_used": r["last_used"]}
        return {**d, "user": r["user"]} if with_user else d

    def create(self, user: str, name: str) -> tuple[dict, str] | None:
        """A new key for `user`, returned once; None if they already have the most allowed."""
        key = PREFIX + "".join(secrets.choice(ALPHABET) for _ in range(32))
        with self._lock, self._db() as db:
            if db.execute("SELECT COUNT(*) FROM keys WHERE user = ?", (user,)).fetchone()[0] >= MAX_KEYS_PER_PERSON:
                return None
            cur = db.execute("INSERT INTO keys (user, name, hash, tail, created) VALUES (?, ?, ?, ?, ?)",
                             (user, name, _hash(key), key[-4:], _now()))
            row = db.execute("SELECT * FROM keys WHERE id = ?", (cur.lastrowid,)).fetchone()
        return self._out(row), key

    def mine(self, user: str) -> list[dict]:
        with self._db() as db:
            rows = db.execute("SELECT * FROM keys WHERE user = ? ORDER BY id DESC", (user,)).fetchall()
        return [self._out(r) for r in rows]

    def everyone(self) -> list[dict]:
        with self._db() as db:
            rows = db.execute("SELECT * FROM keys ORDER BY user, id DESC").fetchall()
        return [self._out(r, with_user=True) for r in rows]

    def remove(self, key_id: int, user: str | None = None) -> bool:
        """Remove one key; with `user`, only if it's theirs."""
        q, args = ("DELETE FROM keys WHERE id = ? AND user = ?", (key_id, user)) if user is not None else ("DELETE FROM keys WHERE id = ?", (key_id,))
        with self._lock, self._db() as db:
            return db.execute(q, args).rowcount > 0

    def remove_all(self) -> int:
        with self._lock, self._db() as db:
            return db.execute("DELETE FROM keys").rowcount

    def lookup(self, key: str) -> str | None:
        """The person a key belongs to (and note that it was used), or None."""
        if not key.startswith(PREFIX) or len(key) > 64:
            return None
        h = _hash(key)
        with self._lock, self._db() as db:
            row = db.execute("SELECT id, user FROM keys WHERE hash = ?", (h,)).fetchone()
            if row is None:
                return None
            db.execute("UPDATE keys SET last_used = ? WHERE id = ?", (_now(), row["id"]))
        return row["user"]
