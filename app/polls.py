"""Polls and forms (FM-141, docs/plans/polls.md): a straw poll for business, kept on the company's own server.

A poll is a form with one question; a form is a poll with several. Polls and their answers live in a small SQLite file
(polls.db in FILEMILL_DATA_DIR) and are deleted a set number of days after they close. Files are never involved.

Privacy, in the words the voting page uses:
- "public":    everyone who can see the results sees who answered what (like Doodle).
- "private":   only the poll's owner sees who answered what; others see totals (Doodle's hidden poll). The default.
- "anonymous": no one sees who answered what, the owner and IT included. The database keeps a keyed hash of the voter
               (so each person answers once, and can change their answer) but no name, and only the day of the answer,
               not the time, so it can't be matched against the audit log. Results wait for a minimum number of answers.

One person, one answer: with sign-in on the voter is the signed-in person; with sign-in off, a random browser cookie.
Contract in docs/api.md."""
import csv
import hashlib
import hmac
import io
import json
import math
import random
import re
import secrets
import sqlite3
import threading
import time
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

TYPES = ("single", "multi", "yesno", "dates", "rating", "nps", "ranking", "likert", "number", "words", "text")
NAMES = ("public", "private", "anonymous")
RESULTS = ("always", "after_vote", "after_close", "owner")
MAX_QUESTIONS, MAX_OPTIONS, MAX_SLOTS, MAX_STATEMENTS = 30, 50, 60, 20
MAX_TITLE, MAX_LABEL, MAX_HELP, MAX_TEXT, MAX_NAME = 200, 200, 500, 2000, 80
KEEP_DEFAULT, KEEP_MAX = 30, 365
# Ceilings so a script (or sign-in off and a lot of browsers) can't fill the disk.
MAX_POLLS, MAX_ANSWERS = 5000, 5000
ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"  # no 0/o, 1/l/i: easy to read out or type from a slide
LIKERT = {5: ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"],
          7: ["Strongly disagree", "Disagree", "Somewhat disagree", "Neutral", "Somewhat agree", "Agree", "Strongly agree"]}
_ID = re.compile(r"^[a-z0-9]{1,12}$")
_HM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_WORD_STRIP = re.compile(r"^[^\w]+|[^\w]+$", re.UNICODE)

SCHEMA = """
CREATE TABLE IF NOT EXISTS polls (
  id TEXT PRIMARY KEY,
  owner TEXT,
  key_hash TEXT NOT NULL,
  created TEXT NOT NULL,
  updated TEXT NOT NULL,
  closed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  copied_from TEXT,
  body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS polls_owner ON polls (owner, created);
CREATE TABLE IF NOT EXISTS answers (
  poll_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  name TEXT,
  day TEXT NOT NULL,
  ts TEXT,
  answers TEXT NOT NULL,
  PRIMARY KEY (poll_id, voter)
);
"""


class PollError(ValueError):
    """The message is shown to people as it is."""


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(d: datetime) -> str:
    return d.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_iso(s: str | None) -> datetime | None:
    if not s:
        return None
    try:
        d = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError:
        return None
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


# ---- Checking what people send ---------------------------------------------------------------------------------

def _text(v, limit: int, what: str, required: bool = False) -> str:
    s = " ".join(str(v or "").split()) if limit <= MAX_LABEL else str(v or "").strip().replace("\r\n", "\n")
    if len(s) > limit:
        raise PollError(f"{what} is too long: keep it under {limit} characters.")
    if required and not s:
        raise PollError(f"{what} can't be empty.")
    return s


def _int(v, lo: int, hi: int, default: int | None, what: str) -> int | None:
    if v in (None, ""):
        return default
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise PollError(f"{what} must be a whole number.")
    if not lo <= n <= hi:
        raise PollError(f"{what} must be between {lo} and {hi}.")
    return n


def _num(v, what: str) -> float | None:
    if v in (None, ""):
        return None
    try:
        n = float(v)
    except (TypeError, ValueError):
        raise PollError(f"{what} must be a number.")
    if not math.isfinite(n):
        raise PollError(f"{what} must be a number.")
    return n


def _items(raw, limit: int, what: str, need: int, qn: str) -> list[dict]:
    if not isinstance(raw, list):
        raw = []
    out, seen = [], set()
    for i, o in enumerate(raw):
        o = o if isinstance(o, dict) else {"label": o}
        label = _text(o.get("label"), MAX_LABEL, f"A {what} in {qn}")
        if not label:
            continue
        oid = str(o.get("id") or "")
        if not _ID.match(oid) or oid in seen:
            oid = next(c for c in (f"o{j}" for j in range(i + 1, i + 999)) if c not in seen)
        seen.add(oid)
        out.append({"id": oid, "label": label})
    if len(out) > limit:
        raise PollError(f"{qn} has more than {limit} {what}s.")
    if len({o["label"].lower() for o in out}) < len(out):
        raise PollError(f"{qn} has the same {what} twice.")
    if len(out) < need:
        raise PollError(f"{qn} needs at least {need} {what}s." if need > 1 else f"{qn} needs a {what}.")
    return out


def _slots(raw, qn: str) -> list[dict]:
    if not isinstance(raw, list):
        raw = []
    out, seen = [], set()
    for i, s in enumerate(raw):
        if not isinstance(s, dict):
            continue
        try:
            day = date.fromisoformat(str(s.get("date") or "")).isoformat()
        except ValueError:
            raise PollError(f"A date in {qn} isn't a real date.")
        start, end = str(s.get("start") or ""), str(s.get("end") or "")
        if start and not _HM.match(start) or end and not _HM.match(end):
            raise PollError(f"A time in {qn} must look like 09:30.")
        if end and not start:
            start, end = end, ""
        if start and end and end <= start:
            raise PollError(f"In {qn}, a slot ends before it starts.")
        sid = str(s.get("id") or "")
        if not _ID.match(sid) or sid in seen:
            sid = next(c for c in (f"s{j}" for j in range(i + 1, i + 999)) if c not in seen)
        seen.add(sid)
        out.append({"id": sid, "date": day, "start": start, "end": end})
    if len(out) > MAX_SLOTS:
        raise PollError(f"{qn} has more than {MAX_SLOTS} slots.")
    if len({(s["date"], s["start"], s["end"]) for s in out}) < len(out):
        raise PollError(f"{qn} has the same slot twice.")
    if not out:
        raise PollError(f"{qn} needs at least one date.")
    return sorted(out, key=lambda s: (s["date"], s["start"], s["end"]))


def clean_question(q, n: int) -> dict:
    if not isinstance(q, dict):
        raise PollError("A question is missing its details.")
    qn = f"question {n}"
    t = q.get("type")
    if t not in TYPES:
        raise PollError(f"{qn.capitalize()} has a type FileMill doesn't know.")
    out = {"id": str(q.get("id")) if _ID.match(str(q.get("id") or "")) else f"q{n}", "type": t,
           "title": _text(q.get("title"), MAX_TITLE, f"The question in {qn}", required=True),
           "help": _text(q.get("help"), MAX_HELP, f"The note under {qn}"),
           "required": q.get("required", t not in ("text", "words")) is not False}
    cap = lambda: _int(q.get("cap"), 1, 10_000, None, f"The limit in {qn}")  # noqa: E731
    if t in ("single", "multi", "ranking"):
        out["options"] = _items(q.get("options"), MAX_OPTIONS, "choice", 2, qn)
        out["shuffle"] = bool(q.get("shuffle"))
    if t in ("single", "multi"):
        out["other"] = bool(q.get("other"))
        out["cap"] = cap()
    if t == "multi":
        k = len(out["options"]) + (1 if out["other"] else 0)
        out["min"] = _int(q.get("min"), 0, k, 0, f"The fewest picks in {qn}")
        out["max"] = _int(q.get("max"), 1, k, k, f"The most picks in {qn}")
        if out["min"] > out["max"]:
            raise PollError(f"In {qn}, the fewest picks is more than the most.")
    if t == "yesno":
        out["maybe"] = q.get("maybe", True) is not False
    if t == "dates":
        out["slots"] = _slots(q.get("slots"), qn)
        out["maybe"] = q.get("maybe", True) is not False
        out["cap"] = cap()
    if t == "rating":
        out["scale"] = 10 if str(q.get("scale")) == "10" else 5
        out["style"] = "numbers" if q.get("style") == "numbers" or out["scale"] == 10 else "stars"
        out["low"] = _text(q.get("low"), 40, f"The low end label in {qn}")
        out["high"] = _text(q.get("high"), 40, f"The high end label in {qn}")
    if t == "likert":
        out["statements"] = _items(q.get("statements"), MAX_STATEMENTS, "statement", 1, qn)
        out["points"] = 7 if str(q.get("points")) == "7" else 5
    if t == "number":
        out["min"], out["max"] = _num(q.get("min"), f"The smallest number in {qn}"), _num(q.get("max"), f"The largest number in {qn}")
        if out["min"] is not None and out["max"] is not None and out["min"] > out["max"]:
            raise PollError(f"In {qn}, the smallest number is more than the largest.")
        out["unit"] = _text(q.get("unit"), 20, f"The unit in {qn}")
    if t == "words":
        out["per"] = _int(q.get("per"), 1, 3, 3, f"Words per person in {qn}")
    if t == "text":
        out["long"] = bool(q.get("long"))
        out["max"] = _int(q.get("max"), 10, MAX_TEXT, 500 if not out["long"] else MAX_TEXT, f"The longest answer in {qn}")
    return out


def clean_settings(s, keep_max: int = KEEP_MAX) -> dict:
    s = s if isinstance(s, dict) else {}
    names = s.get("names") if s.get("names") in NAMES else "private"
    closes = s.get("closes") or None
    if closes is not None:
        d = parse_iso(closes)
        if d is None:
            raise PollError("The closing time isn't a real date and time.")
        closes = iso(d)
    return {
        "names": names,
        "results": s.get("results") if s.get("results") in RESULTS else "after_vote",
        "change": s.get("change", True) is not False,
        "closes": closes,
        "max_answers": _int(s.get("max_answers"), 1, 100_000, None, "The most answers"),
        "threshold": _int(s.get("threshold"), 1, 50, 3 if names == "anonymous" else 1, "The fewest answers before results show"),
        "keep_days": _int(s.get("keep_days"), 1, keep_max, min(KEEP_DEFAULT, keep_max), "How long to keep it"),
        # Guests can answer without signing in (only where an admin allows it, and only with sign-in on).
        "guests": bool(s.get("guests")),
    }


def clean_poll(body, keep_max: int = KEEP_MAX) -> dict:
    if not isinstance(body, dict):
        raise PollError("That poll is missing its details.")
    qs = body.get("questions")
    if not isinstance(qs, list) or not qs:
        raise PollError("Add a question first.")
    if len(qs) > MAX_QUESTIONS:
        raise PollError(f"A form can have up to {MAX_QUESTIONS} questions.")
    questions = [clean_question(q, i + 1) for i, q in enumerate(qs)]
    seen = set()
    for i, q in enumerate(questions):
        if q["id"] in seen:
            q["id"] = next(c for c in (f"q{j}" for j in range(i + 1, i + 999)) if c not in seen)
        seen.add(q["id"])
    title = _text(body.get("title"), MAX_TITLE, "The title") or questions[0]["title"]
    return {"title": title, "intro": _text(body.get("intro"), 2000, "The introduction"),
            "thanks": _text(body.get("thanks"), 500, "The thank-you message"),
            "questions": questions, "settings": clean_settings(body.get("settings"), keep_max)}


def clean_answer(q: dict, v):
    """One question's answer, checked and tidied, or None when it's left blank. Raises PollError with what's wrong."""
    t, title = q["type"], q["title"]
    blank = v is None or v == "" or v == [] or v == {}
    if blank:
        if q["required"]:
            raise PollError(f"Answer “{title}” first.")
        return None
    ids = {o["id"] for o in q.get("options", [])}
    if t == "single":
        if isinstance(v, dict) and q.get("other"):
            other = _text(v.get("other"), MAX_LABEL, "Your other answer")
            if not other:
                raise PollError(f"Type your answer for “{title}”, or pick one.")
            return {"other": other}
        if v not in ids:
            raise PollError(f"Pick one of the choices for “{title}”.")
        return v
    if t == "multi":
        if not isinstance(v, list):
            raise PollError(f"Pick from the choices for “{title}”.")
        picks, other = [], None
        for x in v:
            if isinstance(x, dict) and q.get("other"):
                other = _text(x.get("other"), MAX_LABEL, "Your other answer") or None
            elif x in ids and x not in picks:
                picks.append(x)
            else:
                raise PollError(f"Pick from the choices for “{title}”.")
        k = len(picks) + (1 if other else 0)
        if k < q["min"]:
            raise PollError(f"Pick at least {q['min']} for “{title}”.")
        if k > q["max"]:
            raise PollError(f"Pick up to {q['max']} for “{title}”.")
        if not k:
            if q["required"]:
                raise PollError(f"Answer “{title}” first.")
            return None
        return picks + ([{"other": other}] if other else [])
    if t == "yesno":
        if v not in (("yes", "maybe", "no") if q["maybe"] else ("yes", "no")):
            raise PollError(f"Answer “{title}” with yes{', maybe' if q['maybe'] else ''} or no.")
        return v
    if t == "dates":
        if not isinstance(v, dict):
            raise PollError(f"Say which dates work for “{title}”.")
        ok = ("yes", "maybe", "no") if q["maybe"] else ("yes", "no")
        slots = {s["id"] for s in q["slots"]}
        out = {}
        for sid, a in v.items():
            if sid not in slots or a not in ok:
                raise PollError(f"Say which dates work for “{title}”.")
            out[sid] = a
        if not out:
            if q["required"]:
                raise PollError(f"Answer “{title}” first.")
            return None
        return {s: out.get(s, "no") for s in slots}
    if t in ("rating", "nps"):
        lo, hi = (0, 10) if t == "nps" else (1, q["scale"])
        if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
            raise PollError(f"Pick a number from {lo} to {hi} for “{title}”.")
        return v
    if t == "ranking":
        if not isinstance(v, list) or sorted(v) != sorted(ids) or len(set(v)) != len(v):
            raise PollError(f"Put every choice in order for “{title}”.")
        return v
    if t == "likert":
        if not isinstance(v, dict):
            raise PollError(f"Answer each line of “{title}”.")
        sts = [s["id"] for s in q["statements"]]
        out = {}
        for sid, a in v.items():
            if sid not in sts or isinstance(a, bool) or not isinstance(a, int) or not 1 <= a <= q["points"]:
                raise PollError(f"Answer each line of “{title}”.")
            out[sid] = a
        if q["required"] and len(out) < len(sts):
            raise PollError(f"Answer each line of “{title}”.")
        return out or None
    if t == "number":
        n = _num(v, f"Your answer to “{title}”")
        if q["min"] is not None and n < q["min"] or q["max"] is not None and n > q["max"]:
            lo, hi = q["min"], q["max"]
            fmt = lambda x: f"{x:g}"  # noqa: E731
            raise PollError(f"“{title}” takes a number from {fmt(lo)} to {fmt(hi)}." if lo is not None and hi is not None
                            else f"“{title}” takes a number of at least {fmt(lo)}." if lo is not None else f"“{title}” takes a number up to {fmt(hi)}.")
        return n
    if t == "words":
        raw = v if isinstance(v, list) else re.split(r"[,\n]+", str(v))
        words = [w for w in (_text(x, 40, "A word") for x in raw) if w]
        if len(words) > q["per"]:
            raise PollError(f"Up to {q['per']} for “{title}”." if q["per"] > 1 else f"One word or short phrase for “{title}”.")
        if not words:
            if q["required"]:
                raise PollError(f"Answer “{title}” first.")
            return None
        return words
    if t == "text":
        s = _text(v, q["max"], f"Your answer to “{title}”")
        if not s:
            if q["required"]:
                raise PollError(f"Answer “{title}” first.")
            return None
        return s
    raise PollError("That question can't be answered.")


# ---- Working out results ---------------------------------------------------------------------------------------

def _word(w: str) -> str:
    return _WORD_STRIP.sub("", w.strip().lower())


def instant_runoff(options: list[str], ballots: list[list[str]], tiebreak: dict[str, float]) -> list[dict]:
    """Ranked-choice rounds: count each ballot for its highest choice still in; knock out the last; until someone has
    more than half. A tie for last goes to the fewer points (Borda), then the later choice. Each round names who's out."""
    left = list(options)
    rounds = []
    while left:
        counts = {o: 0 for o in left}
        for b in ballots:
            top = next((o for o in b if o in counts), None)
            if top:
                counts[top] += 1
        total = sum(counts.values())
        best = max(left, key=lambda o: (counts[o], tiebreak.get(o, 0)))
        if len(left) == 1 or (total and counts[best] * 2 > total):
            rounds.append({"counts": counts, "out": None, "winner": best})
            break
        low = min(counts.values())
        out = min((o for o in left if counts[o] == low), key=lambda o: (tiebreak.get(o, 0), -options.index(o)))
        rounds.append({"counts": counts, "out": out, "winner": None})
        left.remove(out)
    return rounds


def question_results(q: dict, rows: list[tuple[str | None, object]], show_names: bool) -> dict:
    """rows: (name or None, this question's answer or None) for everyone who answered the form."""
    got = [(n, a) for n, a in rows if a is not None]
    r: dict = {"id": q["id"], "type": q["type"], "n": len(got)}
    who = lambda pick: sorted(n for n, a in got if n and pick(a)) if show_names else None  # noqa: E731
    t = q["type"]
    if t in ("single", "multi"):
        picks = (lambda a: [a]) if t == "single" else (lambda a: a)
        counts = Counter(x for _, a in got for x in picks(a) if isinstance(x, str))
        r["counts"] = {o["id"]: counts.get(o["id"], 0) for o in q["options"]}
        r["other"] = sorted(x["other"] for _, a in got for x in picks(a) if isinstance(x, dict))
        if show_names:
            r["names"] = {o["id"]: who(lambda a, i=o["id"]: i in picks(a)) for o in q["options"]}
    elif t == "yesno":
        c = Counter(a for _, a in got)
        r["counts"] = {k: c.get(k, 0) for k in (("yes", "maybe", "no") if q["maybe"] else ("yes", "no"))}
        if show_names:
            r["names"] = {k: who(lambda a, k=k: a == k) for k in r["counts"]}
    elif t == "dates":
        per = {}
        for s in q["slots"]:
            c = Counter(a.get(s["id"], "no") for _, a in got)
            per[s["id"]] = {"yes": c.get("yes", 0), "maybe": c.get("maybe", 0), "no": c.get("no", 0)}
            if show_names:
                per[s["id"]]["names"] = {k: who(lambda a, i=s["id"], k=k: a.get(i, "no") == k) for k in ("yes", "maybe", "no")}
        r["slots"] = per
        ranked = sorted(q["slots"], key=lambda s: (-(per[s["id"]]["yes"] + per[s["id"]]["maybe"]), -per[s["id"]]["yes"], s["date"], s["start"]))
        r["best"] = ranked[0]["id"] if got and (per[ranked[0]["id"]]["yes"] + per[ranked[0]["id"]]["maybe"]) else None
    elif t in ("rating", "nps"):
        lo, hi = (0, 10) if t == "nps" else (1, q["scale"])
        c = Counter(a for _, a in got)
        r["dist"] = [c.get(k, 0) for k in range(lo, hi + 1)]
        r["avg"] = round(sum(a for _, a in got) / len(got), 2) if got else None
        if t == "nps":
            p = sum(1 for _, a in got if a >= 9)
            d = sum(1 for _, a in got if a <= 6)
            r.update(promoters=p, passives=len(got) - p - d, detractors=d, score=round(100 * (p - d) / len(got)) if got else None)
    elif t == "ranking":
        ids = [o["id"] for o in q["options"]]
        k = len(ids)
        points = {i: 0 for i in ids}
        place = {i: [0] * k for i in ids}
        for _, a in got:
            for pos, i in enumerate(a):
                points[i] += k - 1 - pos
                place[i][pos] += 1
        r["points"] = points
        r["places"] = place  # how many put each choice 1st, 2nd, …
        r["avg_place"] = {i: round(sum((p + 1) * n for p, n in enumerate(place[i])) / len(got), 2) if got else None for i in ids}
        r["rounds"] = instant_runoff(ids, [a for _, a in got], points) if got else []
    elif t == "likert":
        per = {}
        for s in q["statements"]:
            vals = [a[s["id"]] for _, a in got if s["id"] in a]
            c = Counter(vals)
            per[s["id"]] = {"dist": [c.get(k, 0) for k in range(1, q["points"] + 1)], "n": len(vals),
                            "avg": round(sum(vals) / len(vals), 2) if vals else None}
        r["statements"] = per
    elif t == "number":
        vals = sorted(a for _, a in got)
        r["values"] = vals
        if vals:
            m = len(vals) // 2
            r.update(avg=round(sum(vals) / len(vals), 4), median=vals[m] if len(vals) % 2 else (vals[m - 1] + vals[m]) / 2,
                     min=vals[0], max=vals[-1])
    elif t == "words":
        c: Counter = Counter()
        shown: dict[str, Counter] = {}
        for _, a in got:
            for w in {_word(x) for x in a} - {""}:
                c[w] += 1
            for x in a:
                k = _word(x)
                if k:
                    shown.setdefault(k, Counter())[_WORD_STRIP.sub("", x.strip())] += 1
        r["words"] = [{"w": shown[w].most_common(1)[0][0], "n": n} for w, n in c.most_common(150)]
    elif t == "text":
        r["answers"] = [{"name": n, "text": a} for n, a in got] if show_names else [{"text": a} for _, a in got]
    return r


# ---- The store -------------------------------------------------------------------------------------------------

def new_id() -> str:
    return "".join(secrets.choice(ID_CHARS) for _ in range(8))


def _hash(s: str) -> str:
    return hashlib.sha256(s.encode()).hexdigest()


class Polls:
    def __init__(self, path: Path, secret: bytes | None) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        # Voters are kept as keyed hashes. Without FILEMILL_SECRET_KEY, a key of its own beside the database, so a
        # restart doesn't let everyone answer again.
        self.secret = secret or self._own_key(path.with_name("polls.key"))
        self._lock = threading.Lock()
        self._pruned = 0.0
        with self._db() as db:
            db.executescript(SCHEMA)
        self.prune()

    @staticmethod
    def _own_key(f: Path) -> bytes:
        try:
            k = f.read_bytes()
            if len(k) >= 32:
                return k
        except FileNotFoundError:
            pass
        k = secrets.token_bytes(32)
        f.write_bytes(k)
        try:
            f.chmod(0o600)
        except OSError:
            pass
        return k

    def _db(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA foreign_keys=ON")
        return db

    def voter(self, poll_id: str, identity: str) -> str:
        return hmac.new(self.secret, f"poll:{poll_id}:{identity}".encode(), hashlib.sha256).hexdigest()[:32]

    # -- reading

    def _row(self, db, poll_id: str):
        return db.execute("SELECT * FROM polls WHERE id = ?", (poll_id,)).fetchone()

    @staticmethod
    def _poll(row) -> dict:
        p = json.loads(row["body"])
        p.update(id=row["id"], owner=row["owner"], created=row["created"], updated=row["updated"], closed_at=row["closed_at"],
                 version=row["version"], copied_from=row["copied_from"])
        return p

    def get(self, poll_id: str) -> dict | None:
        if not re.fullmatch(f"[{ID_CHARS}]{{8}}", poll_id or ""):
            return None
        self._maybe_prune()
        with self._db() as db:
            row = self._row(db, poll_id)
            if row is None:
                return None
            p = self._poll(row)
            p["count"] = db.execute("SELECT COUNT(*) FROM answers WHERE poll_id = ?", (poll_id,)).fetchone()[0]
        return p

    def answers(self, poll_id: str) -> list[sqlite3.Row]:
        with self._db() as db:
            return db.execute("SELECT voter, name, day, ts, answers FROM answers WHERE poll_id = ? ORDER BY rowid", (poll_id,)).fetchall()

    def mine(self, voter: str, poll_id: str) -> dict | None:
        with self._db() as db:
            row = db.execute("SELECT name, answers FROM answers WHERE poll_id = ? AND voter = ?", (poll_id, voter)).fetchone()
        return {"name": row["name"], "answers": json.loads(row["answers"])} if row else None

    def owned(self, owner: str | None, keys: dict[str, str]) -> list[dict]:
        """Polls someone made: by their name (sign-in on) or the manage keys this browser keeps (sign-in off)."""
        self._maybe_prune()
        with self._db() as db:
            rows = list(db.execute("SELECT * FROM polls WHERE owner = ? ORDER BY created DESC LIMIT 200", (owner,))) if owner else []
            ids = [k for k in keys if re.fullmatch(f"[{ID_CHARS}]{{8}}", k)][:200]
            if ids:
                extra = db.execute(f"SELECT * FROM polls WHERE id IN ({', '.join('?' * len(ids))})", ids).fetchall()
                have = {r["id"] for r in rows}
                rows += [r for r in extra if r["id"] not in have and hmac.compare_digest(r["key_hash"], _hash(keys[r["id"]]))]
            counts = dict(db.execute(f"SELECT poll_id, COUNT(*) FROM answers WHERE poll_id IN ({', '.join('?' * len(rows))}) GROUP BY poll_id",
                                     [r["id"] for r in rows]).fetchall()) if rows else {}
        out = []
        for r in sorted(rows, key=lambda r: r["created"], reverse=True):
            p = self._poll(r)
            p["count"] = counts.get(r["id"], 0)
            out.append(p)
        return out

    def everyone(self) -> list[dict]:
        """Every poll, for the admin page: titles, owners and counts, never the answers."""
        self._maybe_prune()
        with self._db() as db:
            rows = db.execute("SELECT * FROM polls ORDER BY created DESC LIMIT 1000").fetchall()
            counts = dict(db.execute("SELECT poll_id, COUNT(*) FROM answers GROUP BY poll_id").fetchall())
        out = []
        for r in rows:
            p = self._poll(r)
            p["count"] = counts.get(r["id"], 0)
            out.append(p)
        return out

    def count_open(self, owner: str) -> int:
        return sum(1 for p in self.owned(owner, {}) if not is_closed(p))

    # -- writing

    def create(self, poll: dict, owner: str | None, copied_from: str | None = None) -> tuple[dict, str]:
        key = secrets.token_urlsafe(18)
        ts = iso(now())
        with self._lock, self._db() as db:
            if db.execute("SELECT COUNT(*) FROM polls").fetchone()[0] >= MAX_POLLS:
                raise PollError(f"This FileMill already holds {MAX_POLLS} polls. Delete some old ones (or ask IT to) first.")
            for _ in range(20):
                pid = new_id()
                if self._row(db, pid) is None:
                    break
            db.execute("INSERT INTO polls (id, owner, key_hash, created, updated, body, copied_from) VALUES (?, ?, ?, ?, ?, ?, ?)",
                       (pid, owner, _hash(key), ts, ts, json.dumps(poll), copied_from))
        return self.get(pid), key

    def can_manage(self, p: dict, user: str | None, key: str | None) -> bool:
        if user and p.get("owner") == user:
            return True
        if not key:
            return False
        with self._db() as db:
            row = db.execute("SELECT key_hash FROM polls WHERE id = ?", (p["id"],)).fetchone()
        return bool(row) and hmac.compare_digest(row["key_hash"], _hash(key))

    def update(self, p: dict, new: dict) -> dict:
        """Change a poll. Once it has answers the questions stay as they are, except for wording; settings can change."""
        if p["count"]:
            old = {q["id"]: q for q in p["questions"]}
            if [q["id"] for q in new["questions"]] != list(old) or any(_shape(q) != _shape(old[q["id"]]) for q in new["questions"]):
                raise PollError("People have answered already, so only the wording and settings can change. Run it again as a new poll to change the questions.")
        body = {k: new[k] for k in ("title", "intro", "thanks", "questions", "settings")}
        with self._lock, self._db() as db:
            db.execute("UPDATE polls SET body = ?, updated = ?, version = version + 1 WHERE id = ?", (json.dumps(body), iso(now()), p["id"]))
        return self.get(p["id"])

    def answer(self, p: dict, voter: str, name: str | None, answers: dict) -> None:
        """Save someone's answers (or change them). Checks the per-choice limits against everyone else's answers."""
        anon = p["settings"]["names"] == "anonymous"
        day = now().date().isoformat()
        with self._lock, self._db() as db:
            before = db.execute("SELECT 1 FROM answers WHERE poll_id = ? AND voter = ?", (p["id"], voter)).fetchone()
            if before and not p["settings"]["change"]:
                raise PollError("You've answered this one already, and answers can't be changed.")
            if not before:
                n = db.execute("SELECT COUNT(*) FROM answers WHERE poll_id = ?", (p["id"],)).fetchone()[0]
                if p["settings"]["max_answers"] and n >= p["settings"]["max_answers"]:
                    raise PollError("This poll has all the answers it needs, so it's closed.")
                if n >= MAX_ANSWERS:
                    raise PollError(f"This poll has {MAX_ANSWERS} answers, the most FileMill keeps for one poll.")
            others = [json.loads(r["answers"]) for r in db.execute("SELECT answers FROM answers WHERE poll_id = ? AND voter != ?", (p["id"], voter))]
            for q in p["questions"]:
                if not q.get("cap") or answers.get(q["id"]) is None:
                    continue
                mine = answers[q["id"]]
                if q["type"] == "dates":
                    for s in q["slots"]:
                        if mine.get(s["id"]) in ("yes", "maybe") and sum(1 for o in others if (o.get(q["id"]) or {}).get(s["id"]) in ("yes", "maybe")) >= q["cap"]:
                            raise PollError(f"{slot_label(s)} is full ({q['cap']} people). Pick another.")
                else:
                    picks = [mine] if q["type"] == "single" else mine
                    for o in q["options"]:
                        if o["id"] in picks:
                            taken = sum(1 for x in others if (x.get(q["id"]) == o["id"] if q["type"] == "single" else o["id"] in (x.get(q["id"]) or [])))
                            if taken >= q["cap"]:
                                raise PollError(f"“{o['label']}” is full ({q['cap']} people). Pick another.")
            db.execute("INSERT INTO answers (poll_id, voter, name, day, ts, answers) VALUES (?, ?, ?, ?, ?, ?) "
                       "ON CONFLICT (poll_id, voter) DO UPDATE SET name = excluded.name, day = excluded.day, ts = excluded.ts, answers = excluded.answers",
                       (p["id"], voter, None if anon else name, day, None if anon else iso(now()), json.dumps(answers)))
            db.execute("UPDATE polls SET version = version + 1 WHERE id = ?", (p["id"],))

    def withdraw(self, p: dict, voter: str) -> bool:
        with self._lock, self._db() as db:
            n = db.execute("DELETE FROM answers WHERE poll_id = ? AND voter = ?", (p["id"], voter)).rowcount
            db.execute("UPDATE polls SET version = version + 1 WHERE id = ?", (p["id"],))
        return bool(n)

    def set_closed(self, p: dict, closed: bool) -> dict:
        with self._lock, self._db() as db:
            body = {k: p[k] for k in ("title", "intro", "thanks", "questions", "settings")}
            if not closed:
                # Reopening clears an automatic close that has passed, or it would close again at once.
                c = parse_iso(body["settings"].get("closes"))
                if c and c <= now():
                    body["settings"]["closes"] = None
                if body["settings"].get("max_answers") and p["count"] >= body["settings"]["max_answers"]:
                    body["settings"]["max_answers"] = None
            db.execute("UPDATE polls SET closed_at = ?, body = ?, updated = ?, version = version + 1 WHERE id = ?",
                       (iso(now()) if closed else None, json.dumps(body), iso(now()), p["id"]))
        return self.get(p["id"])

    def clear(self, p: dict) -> None:
        with self._lock, self._db() as db:
            db.execute("DELETE FROM answers WHERE poll_id = ?", (p["id"],))
            db.execute("UPDATE polls SET version = version + 1 WHERE id = ?", (p["id"],))

    def delete(self, poll_id: str) -> None:
        with self._lock, self._db() as db:
            db.execute("DELETE FROM answers WHERE poll_id = ?", (poll_id,))
            db.execute("DELETE FROM polls WHERE id = ?", (poll_id,))

    # -- expiry

    def _maybe_prune(self) -> None:
        if time.monotonic() - self._pruned > 3600:
            self.prune()

    def prune(self, at: datetime | None = None) -> int:
        """Delete polls whose keep time has passed: counted from when they closed, or, for a poll left open with no
        closing time, from its last change or answer."""
        at = at or now()
        gone = []
        with self._db() as db:
            last = dict(db.execute("SELECT poll_id, MAX(day) FROM answers GROUP BY poll_id").fetchall())
            for r in db.execute("SELECT * FROM polls"):
                p = self._poll(r)
                if at >= delete_after(p, last.get(r["id"])):
                    gone.append(r["id"])
        for pid in gone:
            self.delete(pid)
        self._pruned = time.monotonic()
        return len(gone)


def _shape(q: dict) -> tuple:
    """What a question asks, without its wording: the answers already given depend on it."""
    return (q["type"], tuple(o["id"] for o in q.get("options", [])), tuple((s["id"], s["date"], s["start"], s["end"]) for s in q.get("slots", [])),
            tuple(s["id"] for s in q.get("statements", [])), q.get("scale"), q.get("points"), q.get("maybe"))


def closed_when(p: dict, count: int | None = None) -> datetime | None:
    """When the poll closed (or closes), or None while it's open with no end."""
    if p.get("closed_at"):
        return parse_iso(p["closed_at"])
    s = p["settings"]
    c = parse_iso(s.get("closes"))
    if c and c <= now():
        return c
    n = p.get("count") if count is None else count
    if s.get("max_answers") and n is not None and n >= s["max_answers"]:
        return parse_iso(p.get("updated")) or now()
    return None


def is_closed(p: dict) -> bool:
    return closed_when(p) is not None


KEEP_CAP = [KEEP_MAX]  # the admin's ceiling (Admin → Polls & secret links); polls made before a lower one follow it too


def delete_after(p: dict, last_day: str | None = None) -> datetime:
    keep = timedelta(days=min(p["settings"].get("keep_days") or KEEP_DEFAULT, KEEP_CAP[0]))
    c = closed_when(p)
    if c:
        return c + keep
    starts = [parse_iso(p.get("updated")), parse_iso(p.get("created"))]
    if last_day:
        starts.append(datetime.fromisoformat(last_day).replace(tzinfo=timezone.utc) + timedelta(days=1))
    return max(d for d in starts if d) + keep


def slot_label(s: dict) -> str:
    d = date.fromisoformat(s["date"])
    t = f" {s['start']}–{s['end']}" if s["start"] and s["end"] else f" {s['start']}" if s["start"] else ""
    return f"{d.strftime('%a %b')} {d.day}{t}"


def results_visible(p: dict, manager: bool, answered: bool) -> bool:
    if manager:
        return True
    mode, closed = p["settings"]["results"], is_closed(p)
    return mode == "always" or (mode == "after_vote" and (answered or closed)) or (mode == "after_close" and closed)


def results(p: dict, rows: list, manager: bool) -> dict:
    """Totals for every question. Names only where the poll's privacy allows it for this person; nothing at all for an
    anonymous poll until it has enough answers that no one's can be worked out."""
    n = len(rows)
    names = p["settings"]["names"]
    if names == "anonymous" and n < p["settings"]["threshold"]:
        return {"n": n, "held": True, "need": p["settings"]["threshold"], "questions": []}
    show = names == "public" or (names == "private" and manager)
    data = [(r["name"], json.loads(r["answers"])) for r in rows]
    if names == "anonymous":
        random.Random(p["id"]).shuffle(data)  # stored order would hint at who answered when
    out = [question_results(q, [(nm, a.get(q["id"])) for nm, a in data], show) for q in p["questions"]]
    res = {"n": n, "held": False, "questions": out}
    if show:
        res["people"] = sorted({nm for nm, _ in data if nm})
    return res


def _cell(v) -> str:
    s = str(v)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s  # Excel would run a cell starting with = as a formula


def to_csv(p: dict, rows: list) -> str:
    """One row per person, one column per question (a column per date or statement), for Excel. Anonymous polls get no
    names and no times, in a shuffled order."""
    anon = p["settings"]["names"] == "anonymous"
    heads, cols = (["Answered"] if anon else ["Answered", "Name"]), []
    for q in p["questions"]:
        if q["type"] == "dates":
            for s in q["slots"]:
                heads.append(f"{q['title']}: {slot_label(s)}")
                cols.append((q, s["id"]))
        elif q["type"] == "likert":
            for s in q["statements"]:
                heads.append(f"{q['title']}: {s['label']}")
                cols.append((q, s["id"]))
        else:
            heads.append(q["title"])
            cols.append((q, None))
    data = list(rows)
    if anon:
        random.Random(p["id"]).shuffle(data)
    else:
        data.sort(key=lambda r: r["ts"] or r["day"])
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([_cell(h) for h in heads])
    for r in data:
        a = json.loads(r["answers"])
        line = [r["day"]] if anon else [(r["ts"] or r["day"]).replace("T", " ").replace("Z", " UTC"), r["name"] or ""]
        for q, sub in cols:
            line.append(_cell(answer_text(q, a.get(q["id"]), sub)))
        w.writerow(line)
    return "﻿" + buf.getvalue()  # the BOM makes Excel read it as UTF-8


def answer_text(q: dict, a, sub: str | None = None) -> str:
    if a is None:
        return ""
    label = {o["id"]: o["label"] for o in q.get("options", [])}
    t = q["type"]
    if t == "single":
        return a["other"] if isinstance(a, dict) else label.get(a, a)
    if t == "multi":
        return "; ".join(x["other"] if isinstance(x, dict) else label.get(x, x) for x in a)
    if t == "yesno":
        return {"yes": "Yes", "maybe": "Maybe", "no": "No"}[a]
    if t == "dates":
        return {"yes": "Yes", "maybe": "If need be", "no": "No"}.get(a.get(sub, "no"), "")
    if t == "likert":
        v = a.get(sub)
        return f"{v} {LIKERT[q['points']][v - 1]}" if v else ""
    if t == "ranking":
        return " > ".join(label.get(x, x) for x in a)
    if t == "words":
        return ", ".join(a)
    if t == "number":
        return f"{a:g}"
    return str(a)
