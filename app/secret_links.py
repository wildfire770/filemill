"""Share a secret link (FM-142): a password or note behind a link that deletes itself after N views or N days.

The browser encrypts the secret (AES-GCM, Web Crypto) before sending it. The key is only in the link's `#` part, which
browsers never send to a server, so FileMill keeps ciphertext it can't read. With a passphrase, the key also depends on
the passphrase; the browser sends a check value derived from both, so a wrong passphrase is refused here *without*
using up a view (and five wrong tries delete the secret). The check value is useless without the link's key.

A view is the server handing over the ciphertext. When the views or days run out, the ciphertext is deleted and only a
note that it existed is kept (so the sender's list can say "opened 5 times, gone"), until that note expires too.
Contract in docs/api.md."""
import hashlib
import hmac
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

DAYS_MAX, VIEWS_MAX = 90, 100
DAYS_DEFAULT, VIEWS_DEFAULT = 7, 5
MAX_CT = 200_000  # base64 characters of ciphertext: a long note, never a file
WRONG_MAX = 5
KEEP_NOTES_DAYS = 30  # how long "it was opened, it's gone" stays in the sender's list
MAX_LIVE, MAX_LIVE_EACH = 20_000, 200  # links waiting to be opened: on this FileMill, and per person
_ID = re.compile(r"^[A-Za-z0-9_-]{16,32}$")
_B64 = re.compile(r"^[A-Za-z0-9_\-+/=]+$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS secrets (
  id TEXT PRIMARY KEY,
  owner TEXT,
  key_hash TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL,
  views_total INTEGER NOT NULL,
  views_left INTEGER NOT NULL,
  step INTEGER NOT NULL,
  reader_delete INTEGER NOT NULL,
  verifier TEXT,
  wrong INTEGER NOT NULL DEFAULT 0,
  ct TEXT,
  iv TEXT,
  gone TEXT,
  gone_why TEXT
);
CREATE INDEX IF NOT EXISTS secrets_owner ON secrets (owner, created);
"""


class SecretError(ValueError):
    """The message is shown to people as it is."""

    def __init__(self, msg: str, status: int = 400):
        super().__init__(msg)
        self.status = status


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(d: datetime) -> str:
    return d.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse(s: str) -> datetime:
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def _hash(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


def _int(v, lo: int, hi: int, default: int, what: str) -> int:
    if v in (None, ""):
        return default
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise SecretError(f"{what} must be a whole number.")
    if not lo <= n <= hi:
        raise SecretError(f"{what} must be between {lo} and {hi}.")
    return n


GONE = {
    "views": "It has been opened as many times as allowed, so it was deleted.",
    "days": "It reached its time limit, so it was deleted.",
    "deleted": "It was deleted.",
    "wrong": "The passphrase was wrong too many times, so it was deleted.",
}


class Secrets:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._pruned = 0.0
        with self._db() as db:
            db.executescript(SCHEMA)
        self.prune()

    def _db(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        return db

    def _row(self, db, sid: str):
        if not _ID.match(sid or ""):
            return None
        return db.execute("SELECT * FROM secrets WHERE id = ?", (sid,)).fetchone()

    def _expire(self, db, r) -> sqlite3.Row:
        """Close a secret whose time has run out, the moment anyone looks at it."""
        if r is not None and not r["gone"] and parse(r["expires"]) <= now():
            db.execute("UPDATE secrets SET ct = NULL, iv = NULL, verifier = NULL, gone = ?, gone_why = 'days' WHERE id = ?", (iso(now()), r["id"]))
            r = db.execute("SELECT * FROM secrets WHERE id = ?", (r["id"],)).fetchone()
        return r

    # -- making

    def create(self, body: dict, owner: str | None, days_max: int = DAYS_MAX) -> tuple[dict, str]:
        ct, iv = str(body.get("ct") or ""), str(body.get("iv") or "")
        if not ct or not iv:
            raise SecretError("Type the secret first.")
        if len(ct) > MAX_CT:
            raise SecretError("That's too long for a secret link. Send a file another way (or shorten the note).", 413)
        if not _B64.match(ct) or not _B64.match(iv) or len(iv) > 32:
            raise SecretError("The secret didn't arrive in one piece. Try again.")
        verifier = body.get("verifier") or None
        if verifier is not None and (not isinstance(verifier, str) or not re.fullmatch(r"[0-9a-f]{64}", verifier)):
            raise SecretError("The passphrase check didn't arrive in one piece. Try again.")
        days = _int(body.get("days"), 1, days_max, min(DAYS_DEFAULT, days_max), "Days")
        views = _int(body.get("views"), 1, VIEWS_MAX, VIEWS_DEFAULT, "Views")
        sid, key, t = secrets.token_urlsafe(16), secrets.token_urlsafe(18), now()
        with self._lock, self._db() as db:
            if db.execute("SELECT COUNT(*) FROM secrets WHERE gone IS NULL").fetchone()[0] >= MAX_LIVE:
                raise SecretError("FileMill is holding too many unopened secret links right now. Try again later, or ask IT.", 429)
            if owner and db.execute("SELECT COUNT(*) FROM secrets WHERE gone IS NULL AND owner = ?", (owner,)).fetchone()[0] >= MAX_LIVE_EACH:
                raise SecretError(f"You have {MAX_LIVE_EACH} secret links nobody has opened yet. Delete some you don't need first.", 429)
            db.execute("INSERT INTO secrets (id, owner, key_hash, created, expires, views_total, views_left, step, reader_delete, verifier, ct, iv) "
                       "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                       (sid, owner, _hash(key), iso(t), iso(t + timedelta(days=days)), views, views, int(body.get("step", True) is not False),
                        int(body.get("reader_delete", True) is not False), verifier, ct, iv))
        return self.info(sid), key

    # -- reading

    def info(self, sid: str) -> dict | None:
        """What the reader's page needs before opening: never the secret itself, and it doesn't use a view."""
        self._maybe_prune()
        with self._lock, self._db() as db:
            r = self._expire(db, self._row(db, sid))
        if r is None:
            return None
        return {"id": r["id"], "created": r["created"], "expires": r["expires"], "views_total": r["views_total"], "views_left": r["views_left"],
                "step": bool(r["step"]), "reader_delete": bool(r["reader_delete"]), "passphrase": r["verifier"] is not None,
                "gone": r["gone"], "gone_why": r["gone_why"], "owner": r["owner"]}

    def open(self, sid: str, verifier: str | None) -> dict:
        """Hand over the ciphertext and count a view; on the last view, delete it."""
        with self._lock, self._db() as db:
            r = self._expire(db, self._row(db, sid))
            db.commit()  # an expiry noticed just now stays noticed, even though we refuse below
            if r is None:
                raise SecretError("There's no secret at this link. Check you copied all of it.", 404)
            if r["gone"]:
                raise SecretError(f"This secret has gone. {GONE.get(r['gone_why'], '')} Ask whoever sent it to send a new link.", 410)
            if r["verifier"] is not None:
                if not isinstance(verifier, str) or not hmac.compare_digest(r["verifier"], verifier):
                    wrong = r["wrong"] + 1
                    if wrong >= WRONG_MAX:
                        db.execute("UPDATE secrets SET ct = NULL, iv = NULL, verifier = NULL, wrong = ?, gone = ?, gone_why = 'wrong' WHERE id = ?", (wrong, iso(now()), sid))
                        db.commit()  # raising inside the `with` would roll this back
                        raise SecretError("That passphrase isn't right, and that was the last try: the secret has been deleted. Ask for a new link.", 410)
                    db.execute("UPDATE secrets SET wrong = ? WHERE id = ?", (wrong, sid))
                    db.commit()
                    left = WRONG_MAX - wrong
                    raise SecretError(f"That passphrase isn't right. {left} more {'try' if left == 1 else 'tries'}, then the secret is deleted.", 403)
            left = r["views_left"] - 1
            out = {"ct": r["ct"], "iv": r["iv"], "views_left": left, "expires": r["expires"], "reader_delete": bool(r["reader_delete"])}
            if left <= 0:
                db.execute("UPDATE secrets SET views_left = 0, ct = NULL, iv = NULL, verifier = NULL, gone = ?, gone_why = 'views' WHERE id = ?", (iso(now()), sid))
            else:
                db.execute("UPDATE secrets SET views_left = ? WHERE id = ?", (left, sid))
        return out

    def can_manage(self, sid: str, user: str | None, key: str | None) -> bool:
        with self._db() as db:
            r = self._row(db, sid)
        if r is None:
            return False
        return bool(user and r["owner"] == user) or bool(key and hmac.compare_digest(r["key_hash"], _hash(key)))

    def delete(self, sid: str, by_reader: bool) -> None:
        with self._lock, self._db() as db:
            r = self._row(db, sid)
            if r is None:
                raise SecretError("There's no secret at this link.", 404)
            if by_reader and not r["reader_delete"]:
                raise SecretError("Whoever sent this didn't allow it to be deleted from here. It will delete itself when its limit runs out.", 403)
            if not r["gone"]:
                db.execute("UPDATE secrets SET ct = NULL, iv = NULL, verifier = NULL, gone = ?, gone_why = 'deleted' WHERE id = ?", (iso(now()), sid))

    def mine(self, owner: str | None, keys: dict[str, str]) -> list[dict]:
        self._maybe_prune()
        with self._lock, self._db() as db:
            rows = list(db.execute("SELECT * FROM secrets WHERE owner = ? ORDER BY created DESC LIMIT 200", (owner,))) if owner else []
            ids = [k for k in keys if _ID.match(k)][:200]
            if ids:
                have = {r["id"] for r in rows}
                extra = db.execute(f"SELECT * FROM secrets WHERE id IN ({', '.join('?' * len(ids))})", ids).fetchall()
                rows += [r for r in extra if r["id"] not in have and hmac.compare_digest(r["key_hash"], _hash(keys[r["id"]]))]
            rows = [self._expire(db, r) for r in rows]
        return [{"id": r["id"], "created": r["created"], "expires": r["expires"], "views_total": r["views_total"], "views_left": r["views_left"],
                 "opened": r["views_total"] - r["views_left"], "passphrase": r["verifier"] is not None or r["gone_why"] == "wrong",
                 "gone": r["gone"], "gone_why": r["gone_why"]} for r in sorted(rows, key=lambda r: r["created"], reverse=True)]

    def stats(self) -> dict:
        """For the admin page: how many links are waiting and how many went, never what they hold."""
        with self._db() as db:
            live, gone = db.execute("SELECT SUM(gone IS NULL), SUM(gone IS NOT NULL) FROM secrets").fetchone()
            people = db.execute("SELECT COUNT(DISTINCT owner) FROM secrets WHERE owner IS NOT NULL AND gone IS NULL").fetchone()[0]
        return {"live": live or 0, "gone": gone or 0, "people": people or 0}

    # -- tidying

    def _maybe_prune(self) -> None:
        if time.monotonic() - self._pruned > 3600:
            self.prune()

    def prune(self, at: datetime | None = None) -> int:
        """Expire what's past its time, and forget gone secrets after KEEP_NOTES_DAYS."""
        at = at or now()
        with self._lock, self._db() as db:
            db.execute("UPDATE secrets SET ct = NULL, iv = NULL, verifier = NULL, gone = ?, gone_why = 'days' WHERE gone IS NULL AND expires <= ?", (iso(at), iso(at)))
            n = db.execute("DELETE FROM secrets WHERE gone IS NOT NULL AND gone <= ?", (iso(at - timedelta(days=KEEP_NOTES_DAYS)),)).rowcount
        self._pruned = time.monotonic()
        return n


def public(d: dict) -> dict:
    return {k: v for k, v in d.items() if k != "owner"} | {"from": d.get("owner")}

