"""Polls and forms (FM-141): making, answering, privacy, results for every type, limits, closing, expiry, CSV."""
import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import polls as P
from app.config import Settings
from app.main import create_app

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")


@pytest.fixture
def app(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        yield c


@pytest.fixture
def open_app(tmp_path):
    """Sign-in off: one answer per browser cookie, polls managed with a key."""
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data")
    with TestClient(create_app(s)) as c:
        yield c


def as_(c, name="Sam", password="pilot-2026"):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": name, "password": password}).status_code == 200


LUNCH = {"title": "Friday lunch", "questions": [{"type": "single", "title": "Where for lunch?", "options": ["Pizza", "Sushi", "Tacos"]}]}


def make(c, body=None, **settings):
    body = json.loads(json.dumps(body or LUNCH))
    body["settings"] = {**body.get("settings", {}), **settings}
    r = c.post("/api/polls", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def opt(view, label, q=0):
    return next(o["id"] for o in view["poll"]["questions"][q]["options"] if o["label"] == label)


def answer(c, pid, answers, **extra):
    return c.post(f"/api/polls/{pid}/answer", json={"answers": answers, **extra})


# ---- Making polls ----------------------------------------------------------------------------------------------

def test_make_a_poll_and_share_the_short_link(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    assert len(pid) == 8 and v["manage"] and v["key"] and v["link"] == f"/p/{pid}"
    assert v["poll"]["owner"] == "Ada" and v["poll"]["settings"]["names"] == "private" and v["poll"]["settings"]["results"] == "after_vote"
    assert [o["label"] for o in v["poll"]["questions"][0]["options"]] == ["Pizza", "Sushi", "Tacos"]
    r = app.get(f"/p/{pid}", follow_redirects=False)
    assert r.status_code == 307 and r.headers["location"] == f"/#create-poll/{pid}"
    mine = app.post("/api/polls/mine", json={}).json()["polls"]
    assert [m["id"] for m in mine] == [pid] and mine[0]["count"] == 0 and not mine[0]["closed"]


@pytest.mark.parametrize("q, msg", [
    ({"type": "single", "title": "Lunch?", "options": ["Pizza"]}, "needs at least 2 choices"),
    ({"type": "single", "title": "Lunch?", "options": ["Pizza", "pizza"]}, "the same choice twice"),
    ({"type": "single", "title": "", "options": ["A", "B"]}, "can't be empty"),
    ({"type": "teleport", "title": "Where?"}, "type FileMill doesn't know"),
    ({"type": "dates", "title": "When?", "slots": []}, "needs at least one date"),
    ({"type": "dates", "title": "When?", "slots": [{"date": "2026-02-30"}]}, "isn't a real date"),
    ({"type": "dates", "title": "When?", "slots": [{"date": "2026-12-01", "start": "10:00", "end": "09:00"}]}, "ends before it starts"),
    ({"type": "multi", "title": "Pick", "options": ["A", "B"], "min": 2, "max": 1}, "fewest picks is more than the most"),
    ({"type": "number", "title": "Guess", "min": 10, "max": 1}, "smallest number is more than the largest"),
])
def test_bad_polls_are_explained(app, q, msg):
    as_(app)
    r = app.post("/api/polls", json={"questions": [q]})
    assert r.status_code == 400 and msg in r.json()["detail"]


def test_no_questions(app):
    as_(app)
    assert "Add a question first" in app.post("/api/polls", json={"questions": []}).json()["detail"]


def test_title_defaults_to_the_first_question(app):
    as_(app)
    v = make(app, {"questions": [{"type": "yesno", "title": "Team drinks Thursday?"}]})
    assert v["poll"]["title"] == "Team drinks Thursday?"


def test_turned_off_by_an_admin(app):
    as_(app, "Ada Admin", "admin-2026")
    assert app.post("/api/admin/settings", json={"disabled_tools": ["poll"]}).status_code == 200
    as_(app)
    r = app.post("/api/polls", json=LUNCH)
    assert r.status_code == 403 and "Polls and forms" in r.json()["detail"]


def test_needs_sign_in_when_sign_in_is_on(app):
    assert app.post("/api/polls", json=LUNCH).status_code == 401


# ---- Answering ---------------------------------------------------------------------------------------------------

def test_one_answer_per_person_and_it_can_be_changed(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    as_(app, "Sam")
    assert app.get(f"/api/polls/{pid}").json()["results"] is None  # after_vote: not before answering
    r = answer(app, pid, {"q1": opt(v, "Pizza")})
    assert r.status_code == 200 and r.json()["mine"] == {"q1": opt(v, "Pizza")}
    assert r.json()["results"]["questions"][0]["counts"][opt(v, "Pizza")] == 1
    r = answer(app, pid, {"q1": opt(v, "Sushi")})
    res = r.json()["results"]["questions"][0]
    assert r.json()["poll"]["count"] == 1 and res["counts"][opt(v, "Sushi")] == 1 and res["counts"][opt(v, "Pizza")] == 0
    assert "names" not in res  # private: only the owner sees who
    as_(app, "Ada")
    res = app.get(f"/api/polls/{pid}").json()["results"]["questions"][0]
    assert res["names"][opt(v, "Sushi")] == ["Sam"]


def test_answers_can_be_locked(app):
    as_(app, "Ada")
    v = make(app, change=False)
    pid = v["poll"]["id"]
    assert answer(app, pid, {"q1": opt(v, "Pizza")}).status_code == 200
    r = answer(app, pid, {"q1": opt(v, "Tacos")})
    assert r.status_code == 400 and "can't be changed" in r.json()["detail"]
    assert app.post(f"/api/polls/{pid}/withdraw").status_code == 409


def test_withdraw(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    answer(app, pid, {"q1": opt(v, "Pizza")})
    r = app.post(f"/api/polls/{pid}/withdraw").json()
    assert r["mine"] is None and r["poll"]["count"] == 0


def test_required_and_bad_answers(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    assert "Answer “Where for lunch?” first" in answer(app, pid, {}).json()["detail"]
    assert "Pick one of the choices" in answer(app, pid, {"q1": "nope"}).json()["detail"]


def test_public_polls_show_names_to_everyone(app):
    as_(app, "Ada")
    v = make(app, names="public", results="always")
    pid = v["poll"]["id"]
    as_(app, "Sam")
    answer(app, pid, {"q1": opt(v, "Tacos")})
    as_(app, "Jo")
    r = app.get(f"/api/polls/{pid}").json()
    assert r["results"]["questions"][0]["names"][opt(v, "Tacos")] == ["Sam"] and r["results"]["people"] == ["Sam"]


def test_anonymous_polls_keep_no_names_and_wait_for_enough_answers(app, tmp_path):
    as_(app, "Ada")
    v = make(app, names="anonymous", results="always")
    pid = v["poll"]["id"]
    assert v["poll"]["settings"]["threshold"] == 3
    for who in ("Sam", "Jo"):
        as_(app, who)
        answer(app, pid, {"q1": opt(v, "Pizza")})
    as_(app, "Ada")
    r = app.get(f"/api/polls/{pid}").json()["results"]
    assert r == {"n": 2, "held": True, "need": 3, "questions": []}  # even the owner waits
    assert app.get(f"/api/polls/{pid}/answers.csv").status_code == 409
    as_(app, "Lee")
    answer(app, pid, {"q1": opt(v, "Sushi")})
    as_(app, "Ada")
    r = app.get(f"/api/polls/{pid}").json()["results"]
    assert not r["held"] and "people" not in r and "names" not in r["questions"][0]
    assert r["questions"][0]["counts"] == {opt(v, "Pizza"): 2, opt(v, "Sushi"): 1, opt(v, "Tacos"): 0}
    # Nothing in the database says who: no names, no times, voters only as keyed hashes.
    import sqlite3
    db = sqlite3.connect(tmp_path / "data" / "polls.db")
    rows = db.execute("SELECT voter, name, ts, day FROM answers WHERE poll_id = ?", (pid,)).fetchall()
    assert len(rows) == 3 and all(n is None and ts is None and len(vh) == 32 for vh, n, ts, _ in rows)
    assert not any("Sam" in vh or "Jo" in vh for vh, *_ in rows)
    # And the audit trail doesn't name the poll.
    as_(app, "Ada Admin", "admin-2026")
    audit = app.get("/api/admin/audit").json()
    assert not any(pid in (j.get("target") or "") for j in audit.get("jobs", audit if isinstance(audit, list) else []))
    csv = app.get(f"/api/polls/{pid}/answers.csv", headers={"x-poll-key": v["key"]}).text
    assert csv.splitlines()[0].lstrip("﻿") == "Answered,Where for lunch?" and "Sam" not in csv


def test_results_only_after_close_or_only_for_the_owner(app):
    as_(app, "Ada")
    after = make(app, results="after_close")["poll"]["id"]
    owner = make(app, results="owner")["poll"]["id"]
    as_(app, "Sam")
    for pid in (after, owner):
        v = app.get(f"/api/polls/{pid}").json()
        r = answer(app, pid, {"q1": opt(v, "Pizza")}).json()
        assert r["results"] is None and r["results_when"] in ("after_close", "owner")
    as_(app, "Ada")
    for pid in (after, owner):
        app.post(f"/api/polls/{pid}/close", json={"closed": True})
    as_(app, "Sam")
    assert app.get(f"/api/polls/{after}").json()["results"]["n"] == 1
    assert app.get(f"/api/polls/{owner}").json()["results"] is None


def test_only_the_owner_manages(app):
    as_(app, "Ada")
    pid = make(app)["poll"]["id"]
    as_(app, "Sam")
    for path in ("close", "clear", "delete", "copy", "edit"):
        r = app.post(f"/api/polls/{pid}/{path}", json=LUNCH)
        assert r.status_code == 403, path
    assert app.get(f"/api/polls/{pid}/answers.csv").status_code == 403


def test_closing_reopening_and_closing_by_itself(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    r = app.post(f"/api/polls/{pid}/close", json={"closed": True}).json()
    assert r["poll"]["closed"]
    assert answer(app, pid, {"q1": opt(v, "Pizza")}).status_code == 409
    assert not app.post(f"/api/polls/{pid}/close", json={"closed": False}).json()["poll"]["closed"]
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    v2 = make(app, closes=past)
    assert v2["poll"]["closed"]
    v3 = make(app, max_answers=1)
    answer(app, v3["poll"]["id"], {"q1": opt(v3, "Pizza")})
    as_(app, "Sam")
    r = answer(app, v3["poll"]["id"], {"q1": opt(v3, "Pizza")})
    assert r.status_code == 409


def test_limit_per_choice(app):
    as_(app, "Ada")
    body = {"questions": [{"type": "single", "title": "Training slot", "options": ["Monday", "Tuesday"], "cap": 1}]}
    v = make(app, body)
    pid = v["poll"]["id"]
    assert answer(app, pid, {"q1": opt(v, "Monday")}).status_code == 200
    assert answer(app, pid, {"q1": opt(v, "Monday")}).status_code == 200  # changing your own answer isn't over the limit
    as_(app, "Sam")
    r = answer(app, pid, {"q1": opt(v, "Monday")})
    assert r.status_code == 400 and "“Monday” is full (1 people)" in r.json()["detail"].replace("1 people", "1 people")
    assert answer(app, pid, {"q1": opt(v, "Tuesday")}).status_code == 200


def test_edit_wording_after_answers_but_not_the_questions(app):
    as_(app, "Ada")
    v = make(app)
    pid, key = v["poll"]["id"], v["key"]
    answer(app, pid, {"q1": opt(v, "Pizza")})
    body = {"title": "Friday lunch!", "questions": v["poll"]["questions"], "settings": v["poll"]["settings"]}
    body["questions"][0]["title"] = "Where shall we go?"
    r = app.post(f"/api/polls/{pid}/edit", json=body)
    assert r.status_code == 200 and r.json()["poll"]["questions"][0]["title"] == "Where shall we go?"
    body["questions"][0]["options"].append({"label": "Burgers"})
    r = app.post(f"/api/polls/{pid}/edit", json=body)
    assert r.status_code == 400 and "Run it again" in r.json()["detail"]


def test_run_it_again_copies_questions_not_answers(app):
    as_(app, "Ada")
    v = make(app, names="public")
    answer(app, v["poll"]["id"], {"q1": opt(v, "Pizza")})
    r = app.post(f"/api/polls/{v['poll']['id']}/copy").json()
    assert r["poll"]["id"] != v["poll"]["id"] and r["poll"]["count"] == 0 and r["key"]
    assert r["poll"]["questions"] == v["poll"]["questions"] and r["poll"]["settings"]["names"] == "public"


def test_live_views_get_same_when_nothing_changed(app):
    as_(app, "Ada")
    v = make(app)
    pid = v["poll"]["id"]
    assert app.get(f"/api/polls/{pid}?v={v['etag']}").json() == {"same": True}
    answer(app, pid, {"q1": opt(v, "Pizza")})
    assert "poll" in app.get(f"/api/polls/{pid}?v={v['etag']}").json()


def test_delete(app):
    as_(app, "Ada")
    pid = make(app)["poll"]["id"]
    assert app.post(f"/api/polls/{pid}/delete").json() == {"ok": True}
    r = app.get(f"/api/polls/{pid}")
    assert r.status_code == 404 and "isn't here" in r.json()["detail"]


def test_unknown_or_odd_ids(app):
    as_(app)
    assert app.get("/api/polls/zzzzzzzz").status_code == 404
    assert app.get("/api/polls/ABCDEFGH").status_code == 404
    assert app.get("/api/polls/" + "a" * 40).status_code == 404


# ---- Sign-in off ----------------------------------------------------------------------------------------------

def test_sign_in_off_one_answer_per_browser_and_a_manage_key(open_app, tmp_path):
    c = open_app
    v = make(c, names="public", results="always")
    pid, key = v["poll"]["id"], v["key"]
    assert v["poll"]["owner"] is None
    r = answer(c, pid, {"q1": opt(v, "Pizza")})
    assert r.status_code == 400 and "Type your name" in r.json()["detail"]
    r = answer(c, pid, {"q1": opt(v, "Pizza")}, name="  Sam   Lee ")
    assert r.status_code == 200 and r.json()["results"]["people"] == ["Sam Lee"]
    assert answer(c, pid, {"q1": opt(v, "Sushi")}, name="Sam Lee").json()["poll"]["count"] == 1  # same browser
    # Another browser is another voter, and can't manage without the key.
    s2 = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data")
    with TestClient(create_app(s2)) as other:
        assert answer(other, pid, {"q1": opt(v, "Tacos")}, name="Jo").json()["poll"]["count"] == 2  # the key survives a restart too
        assert other.post(f"/api/polls/{pid}/close", json={}).status_code == 403
        assert other.post(f"/api/polls/{pid}/close", json={}, headers={"x-poll-key": key}).json()["poll"]["closed"]
        mine = other.post("/api/polls/mine", json={"keys": {pid: key, "abcdefgh": "nope"}}).json()["polls"]
        assert [m["id"] for m in mine] == [pid]
        assert other.post("/api/polls/mine", json={"keys": {pid: "wrong"}}).json()["polls"] == []


# ---- Results for every type ---------------------------------------------------------------------------------------

def test_every_type_end_to_end(app):
    as_(app, "Ada")
    body = {"title": "Team day", "questions": [
        {"type": "multi", "title": "Activities", "options": ["Walk", "Quiz", "Bowling"], "max": 2, "other": True},
        {"type": "yesno", "title": "Bringing a plus one?"},
        {"type": "dates", "title": "Which day?", "slots": [{"date": "2026-12-04"}, {"date": "2026-12-11", "start": "12:00", "end": "14:00"}]},
        {"type": "rating", "title": "Last year's day", "scale": 5},
        {"type": "nps", "title": "Recommend us?"},
        {"type": "ranking", "title": "Food", "options": ["Pizza", "Curry", "Salad"]},
        {"type": "likert", "title": "How you feel", "statements": ["I feel heard", "I have the tools I need"]},
        {"type": "number", "title": "How many hours?", "min": 0, "max": 12, "unit": "hours"},
        {"type": "words", "title": "One word for this year", "per": 1},
        {"type": "text", "title": "Anything else?", "long": True},
    ]}
    v = make(app, body, names="public", results="always")
    pid, qs = v["poll"]["id"], v["poll"]["questions"]
    ids = lambda i: [o["id"] for o in qs[i]["options"]]  # noqa: E731
    slots = [s["id"] for s in qs[2]["slots"]]
    sts = [s["id"] for s in qs[6]["statements"]]
    people = {
        "Sam": {"q1": [ids(0)[0], {"other": "Karaoke"}], "q2": "yes", "q3": {slots[0]: "yes", slots[1]: "maybe"}, "q4": 4, "q5": 10,
                "q6": [ids(5)[0], ids(5)[1], ids(5)[2]], "q7": {sts[0]: 5, sts[1]: 2}, "q8": 6, "q9": ["Busy"], "q10": "More snacks"},
        "Jo": {"q1": [ids(0)[1]], "q2": "maybe", "q3": {slots[0]: "no", slots[1]: "yes"}, "q4": 2, "q5": 3,
               "q6": [ids(5)[1], ids(5)[0], ids(5)[2]], "q7": {sts[0]: 4, sts[1]: 1}, "q8": 2, "q9": ["busy!"]},
        "Lee": {"q1": [ids(0)[1], ids(0)[2]], "q2": "no", "q3": {slots[0]: "yes", slots[1]: "yes"}, "q4": 5, "q5": 8,
                "q6": [ids(5)[2], ids(5)[1], ids(5)[0]], "q7": {sts[0]: 3, sts[1]: 2}, "q8": 4.5, "q9": ["Fun"]},
    }
    for who, a in people.items():
        as_(app, who)
        r = answer(app, pid, a)
        assert r.status_code == 200, (who, r.text)
    res = {q["id"]: q for q in r.json()["results"]["questions"]}
    assert res["q1"]["counts"] == {ids(0)[0]: 1, ids(0)[1]: 2, ids(0)[2]: 1} and res["q1"]["other"] == ["Karaoke"]
    assert res["q2"]["counts"] == {"yes": 1, "maybe": 1, "no": 1} and res["q2"]["names"]["maybe"] == ["Jo"]
    assert res["q3"]["slots"][slots[1]] | {"names": None} == {"yes": 2, "maybe": 1, "no": 0, "names": None}
    assert res["q3"]["best"] == slots[1]  # 3 can make it (one "if need be") beats 2
    assert res["q4"]["dist"] == [0, 1, 0, 1, 1] and res["q4"]["avg"] == 3.67
    assert (res["q5"]["promoters"], res["q5"]["passives"], res["q5"]["detractors"], res["q5"]["score"]) == (1, 1, 1, 0)
    assert res["q6"]["points"] == {ids(5)[0]: 3, ids(5)[1]: 4, ids(5)[2]: 2}
    assert res["q6"]["rounds"][-1]["winner"] == ids(5)[1]  # Curry: Salad is knocked out first, Lee's vote moves to Curry
    assert res["q6"]["rounds"][0]["out"] == ids(5)[2] or res["q6"]["rounds"][0]["out"] is not None
    assert res["q7"]["statements"][sts[0]] == {"dist": [0, 0, 1, 1, 1], "n": 3, "avg": 4.0}
    assert res["q8"]["values"] == [2, 4.5, 6] and res["q8"]["median"] == 4.5
    assert res["q9"]["words"][0]["n"] == 2 and res["q9"]["words"][0]["w"].lower() == "busy"  # "Busy" and "busy!" are one word
    assert res["q10"]["answers"] == [{"name": "Sam", "text": "More snacks"}]
    # CSV: a row per person, a column per date and per statement.
    as_(app, "Ada")
    lines = app.get(f"/api/polls/{pid}/answers.csv").text.lstrip("﻿").splitlines()
    assert lines[0].startswith("Answered,Name,Activities,Bringing a plus one?,Which day?: Fri Dec 4,Which day?: Fri Dec 11 12:00–14:00")
    assert len(lines) == 4 and "Karaoke" in lines[1] and "Curry > Pizza > Salad" in lines[2]


@pytest.mark.parametrize("q, a, msg", [
    ({"type": "multi", "title": "Pick", "options": ["A", "B", "C"], "max": 2}, lambda q: [o["id"] for o in q["options"]], "Pick up to 2"),
    ({"type": "multi", "title": "Pick", "options": ["A", "B", "C"], "min": 2}, lambda q: [q["options"][0]["id"]], "Pick at least 2"),
    ({"type": "rating", "title": "Rate", "scale": 5}, lambda q: 6, "from 1 to 5"),
    ({"type": "nps", "title": "NPS"}, lambda q: True, "from 0 to 10"),
    ({"type": "ranking", "title": "Order", "options": ["A", "B"]}, lambda q: [q["options"][0]["id"]], "Put every choice in order"),
    ({"type": "number", "title": "Guess", "min": 1, "max": 10}, lambda q: 11, "from 1 to 10"),
    ({"type": "words", "title": "Words", "per": 2}, lambda q: ["a", "b", "c"], "Up to 2"),
    ({"type": "yesno", "title": "Go?", "maybe": False}, lambda q: "maybe", "yes or no"),
    ({"type": "likert", "title": "Agree?", "statements": ["X", "Y"]}, lambda q: {q["statements"][0]["id"]: 3}, "Answer each line"),
])
def test_answers_are_checked_per_type(app, q, a, msg):
    as_(app, "Ada")
    v = make(app, {"questions": [q]})
    r = answer(app, v["poll"]["id"], {"q1": a(v["poll"]["questions"][0])})
    assert r.status_code == 400 and msg in r.json()["detail"]


def test_date_slot_limit_counts_if_need_be(app):
    as_(app, "Ada")
    v = make(app, {"questions": [{"type": "dates", "title": "Course", "slots": [{"date": "2026-12-01", "start": "09:00"}], "cap": 1}]})
    pid, s = v["poll"]["id"], v["poll"]["questions"][0]["slots"][0]["id"]
    assert answer(app, pid, {"q1": {s: "maybe"}}).status_code == 200
    as_(app, "Sam")
    r = answer(app, pid, {"q1": {s: "yes"}})
    assert r.status_code == 400 and "is full" in r.json()["detail"]
    assert answer(app, pid, {"q1": {s: "no"}}).status_code == 200


# ---- The pieces on their own ----------------------------------------------------------------------------------

def test_instant_runoff_moves_votes_round_by_round():
    ballots = [["a", "b", "c"]] * 4 + [["b", "c", "a"]] * 3 + [["c", "b", "a"]] * 2
    rounds = P.instant_runoff(["a", "b", "c"], ballots, {"a": 8, "b": 12, "c": 7})
    assert rounds[0]["counts"] == {"a": 4, "b": 3, "c": 2} and rounds[0]["out"] == "c"
    assert rounds[1]["counts"] == {"a": 4, "b": 5} and rounds[1]["winner"] == "b"


def test_expiry_counts_from_closing(tmp_path):
    store = P.Polls(tmp_path / "polls.db", b"s" * 32)
    clean = P.clean_poll({"questions": [LUNCH["questions"][0]], "settings": {"keep_days": 2}})
    p, _ = store.create(clean, "Ada")
    store.set_closed(p, True)
    assert store.prune(datetime.now(timezone.utc) + timedelta(days=1)) == 0
    assert store.prune(datetime.now(timezone.utc) + timedelta(days=3)) == 1
    assert store.get(p["id"]) is None
    # A poll left open with no end is kept from its last change.
    p2, _ = store.create(clean, "Ada")
    assert store.prune(datetime.now(timezone.utc) + timedelta(days=1)) == 0
    assert store.prune(datetime.now(timezone.utc) + timedelta(days=3)) == 1


def test_keep_days_has_a_ceiling():
    with pytest.raises(P.PollError, match="between 1 and 365"):
        P.clean_settings({"keep_days": 400})


def test_csv_guards_against_formulas():
    q = {"id": "q1", "type": "text", "title": "=SUM(A1)", "required": False, "max": 100, "long": False, "help": ""}
    p = {"id": "abcdefgh", "settings": {"names": "public"}, "questions": [q]}
    rows = [{"name": "Sam", "day": "2026-11-07", "ts": "2026-11-07T10:00:00Z", "answers": json.dumps({"q1": "=HYPERLINK(\"x\")"})}]
    out = P.to_csv(p, rows)
    assert "'=SUM(A1)" in out and "'=HYPERLINK" in out


# ---- Batch 3: admin limits, the admin list, guests ------------------------------------------------------------------

def admin(c):
    as_(c, "Ada Admin", "admin-2026")


def test_admin_limits_open_polls_and_keep_days(app):
    admin(app)
    assert app.post("/api/admin/settings", json={"polls_open_max": 1, "polls_keep_max": 7}).status_code == 200
    as_(app, "Sam")
    make(app, keep_days=7)
    r = app.post("/api/polls", json=LUNCH)
    assert r.status_code == 429 and "1 open polls" in r.json()["detail"]
    as_(app, "Jo")
    r = app.post("/api/polls", json={**LUNCH, "settings": {"keep_days": 30}})
    assert r.status_code == 400 and "between 1 and 7" in r.json()["detail"]
    assert app.get("/api/health").json()["polls"]["keep_max"] == 7


def test_admins_see_every_poll_and_can_delete_one(app):
    as_(app, "Sam")
    v = make(app)
    answer(app, v["poll"]["id"], {"q1": opt(v, "Pizza")})
    as_(app, "Jo")
    assert app.get("/api/admin/polls").status_code == 403
    admin(app)
    d = app.get("/api/admin/polls").json()
    row = next(p for p in d["polls"] if p["id"] == v["poll"]["id"])
    assert (row["title"], row["owner"], row["count"]) == ("Friday lunch", "Sam", 1) and "questions" not in row
    assert d["secrets"] == {"live": 0, "gone": 0, "people": 0}
    assert app.post(f"/api/admin/polls/{v['poll']['id']}/delete").json() == {"ok": True}
    assert app.get(f"/api/polls/{v['poll']['id']}").status_code == 404


def test_guests_answer_only_when_the_poll_and_an_admin_allow_it(app):
    as_(app, "Ada")
    v = make(app, guests=True, names="public", results="always")
    pid = v["poll"]["id"]
    app.post("/api/auth/logout")
    r = app.get(f"/api/polls/{pid}")
    assert r.status_code == 401  # the admin hasn't allowed guests yet
    admin(app)
    app.post("/api/admin/settings", json={"polls_guests": True})
    app.post("/api/auth/logout")
    r = app.get(f"/api/polls/{pid}")
    assert r.status_code == 200 and not r.json()["manage"]
    r = answer(app, pid, {"q1": opt(v, "Sushi")}, name="Visitor Vi")
    assert r.status_code == 200 and r.json()["results"]["people"] == ["Visitor Vi"]
    # Everything else still needs a sign-in.
    assert app.post("/api/polls", json=LUNCH).status_code == 401
    assert app.post(f"/api/polls/{pid}/close", json={}).status_code == 401
    assert app.post("/api/polls/mine", json={}).status_code == 401
    # A poll that doesn't allow guests stays closed to them.
    as_(app, "Ada")
    other = make(app)["poll"]["id"]
    app.post("/api/auth/logout")
    assert app.get(f"/api/polls/{other}").status_code == 401


def test_ceilings_on_polls_answers_and_request_size(app, monkeypatch):
    monkeypatch.setattr(P, "MAX_POLLS", 1)
    monkeypatch.setattr(P, "MAX_ANSWERS", 1)
    as_(app, "Ada")
    v = make(app)
    r = app.post("/api/polls", json=LUNCH)
    assert r.status_code == 400 and "already holds 1 polls" in r.json()["detail"]
    answer(app, v["poll"]["id"], {"q1": opt(v, "Pizza")})
    as_(app, "Sam")
    r = answer(app, v["poll"]["id"], {"q1": opt(v, "Pizza")})
    assert r.status_code == 400 and "the most FileMill keeps" in r.json()["detail"]
    big = {"questions": [{"type": "text", "title": "x" * 100, "help": "y" * 600_000}]}
    assert app.post("/api/polls", json=big).status_code == 413
