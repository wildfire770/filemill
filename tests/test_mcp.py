"""AI assistants (FM-101): personal access keys, and FileMill's tools over MCP at /mcp, behind an admin switch."""
import base64
import io
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app
from conftest import fixture

TRIAL = dict(auth="trial", secret_key="k" * 40, trial_password="pilot-2026", trial_admin_password="admin-2026")


@pytest.fixture
def app(tmp_path):
    s = Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data", **TRIAL)
    with TestClient(create_app(s)) as c:
        yield c


def as_(c, password, name="Sam"):
    c.post("/api/auth/logout")
    assert c.post("/api/auth/login", json={"username": name, "password": password}).status_code == 200


def switch(c, on: bool, **more):
    as_(c, "admin-2026", "Ada Admin")
    assert c.post("/api/admin/settings", json={"assistants": on, **more}).status_code == 200


def new_key(c, name="Jo", key_name="Claude on my laptop") -> str:
    as_(c, "pilot-2026", name)
    r = c.post("/api/assistants/keys", json={"name": key_name})
    assert r.status_code == 200, r.text
    return r.json()["key"]


def rpc(c, key, method, params=None, rid=1, session=None):
    headers = {"Authorization": f"Bearer {key}"} if key else {}
    if session:
        headers["Mcp-Session-Id"] = session
    body = {"jsonrpc": "2.0", "method": method, **({"id": rid} if rid is not None else {}), **({"params": params} if params is not None else {})}
    return c.post("/mcp", json=body, headers=headers)


def file_arg(name):
    return {"name": name, "data": base64.b64encode(fixture(name).read_bytes()).decode()}


def test_off_by_default(app):
    assert app.get("/api/health").json()["assistants"] is False
    assert rpc(app, "fm_whatever", "ping").status_code == 403
    as_(app, "pilot-2026", "Jo")
    assert app.get("/api/assistants").json() == {"enabled": False, "keys": []}
    r = app.post("/api/assistants/keys", json={"name": "Claude"})
    assert (r.status_code, r.json()["detail"]) == (403, "Your IT team has turned AI assistants off. Your keys are kept and will work again when it's turned back on.")


def test_no_assistants_without_sign_in(client):
    assert client.get("/api/health").json()["assistants"] is False
    assert client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "ping"}).status_code == 403
    assert client.get("/api/assistants").status_code == 404


def test_keys_are_shown_once_and_only_to_their_owner(app):
    switch(app, True)
    key = new_key(app)
    assert key.startswith("fm_") and len(key) == 35
    mine = app.get("/api/assistants").json()["keys"]
    assert [(k["name"], k["tail"], k["last_used"]) for k in mine] == [("Claude on my laptop", key[-4:], None)]
    assert "key" not in mine[0] and key not in str(app.get("/api/assistants").json())
    other = new_key(app, "Al", "Copilot")
    as_(app, "admin-2026", "Ada Admin")
    everyone = app.get("/api/admin/assistants").json()["keys"]
    assert sorted((k["user"], k["name"]) for k in everyone) == [("Al", "Copilot"), ("Jo", "Claude on my laptop")]
    al_id = next(k["id"] for k in everyone if k["user"] == "Al")
    as_(app, "pilot-2026", "Jo")
    assert app.post(f"/api/assistants/keys/{al_id}/remove").status_code == 404  # not Jo's
    assert app.get("/api/admin/assistants").status_code == 403
    assert rpc(app, other, "ping").json() == {"jsonrpc": "2.0", "id": 1, "result": {}}


def test_a_key_is_needed(app):
    switch(app, True)
    r = rpc(app, None, "ping")
    assert r.status_code == 401 and r.headers["www-authenticate"].startswith("Bearer")
    assert rpc(app, "fm_" + "x" * 32, "ping").status_code == 401
    assert app.get("/mcp").status_code == 405


def test_initialize_list_and_call(app):
    switch(app, True)
    key = new_key(app)
    r = rpc(app, key, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "claude-code", "version": "2.0"}})
    res, session = r.json()["result"], r.headers["mcp-session-id"]
    assert res["protocolVersion"] == "2025-06-18" and res["serverInfo"]["name"] == "FileMill" and "tools" in res["capabilities"]
    assert rpc(app, key, "notifications/initialized", rid=None, session=session).status_code == 202
    tools = {t["name"]: t for t in rpc(app, key, "tools/list", session=session).json()["result"]["tools"]}
    assert {"convert", "combine", "resize", "pdfcompress", "sign"} <= set(tools) and "cutout" not in tools and "redact" not in tools
    assert tools["convert"]["inputSchema"]["required"] == ["file", "to"] and "png" in tools["convert"]["inputSchema"]["properties"]["to"]["enum"]
    assert tools["resize"]["inputSchema"]["properties"]["params"]["properties"]["max"]["type"] == "integer"
    assert tools["resize"]["annotations"]["readOnlyHint"] is True

    r = rpc(app, key, "tools/call", {"name": "convert", "arguments": {"file": file_arg("photo_rotated.jpg"), "to": "png"}}, session=session)
    out = r.json()["result"]
    assert "isError" not in out and out["content"][0]["text"].startswith("photo_rotated.png (")
    assert out["content"][1]["type"] == "image" and out["content"][1]["mimeType"] == "image/png"
    assert base64.b64decode(out["content"][1]["data"])[:4] == b"\x89PNG"

    jobs = app.get("/api/me/jobs").json()["jobs"]
    assert (jobs[0]["action"], jobs[0]["target"], jobs[0]["via"], jobs[0]["user"]) == ("convert", "png", "Claude", "Jo")
    assert app.get("/api/assistants").json()["keys"][0]["last_used"] is not None


def test_pdfs_come_back_as_resources(app):
    switch(app, True)
    key = new_key(app)
    r = rpc(app, key, "tools/call", {"name": "combine", "arguments": {"files": [file_arg("photo_rotated.jpg"), file_arg("two_pages.pdf")]}})
    res = r.json()["result"]["content"][1]["resource"]
    assert res["mimeType"] == "application/pdf" and res["uri"].startswith("filemill://result/") and base64.b64decode(res["blob"])[:5] == b"%PDF-"
    r = rpc(app, key, "tools/call", {"name": "split", "arguments": {"file": file_arg("two_pages.pdf"), "params": {"mode": "each"}}})
    blob = base64.b64decode(r.json()["result"]["content"][1]["resource"]["blob"])
    assert len(zipfile.ZipFile(io.BytesIO(blob)).namelist()) == 2


def test_problems_come_back_as_tool_errors(app):
    switch(app, True)
    key = new_key(app)
    call = lambda name, args: rpc(app, key, "tools/call", {"name": name, "arguments": args}).json()
    bad = call("resize", {"file": {"name": "x.jpg", "data": "not base64!"}})
    assert bad["result"]["isError"] is True and "base64" in bad["result"]["content"][0]["text"]
    fake = call("resize", {"file": file_arg("fake.png")})
    assert fake["result"]["isError"] is True and fake["result"]["content"][0]["text"] == "FileMill can't read this kind of file yet."
    params = call("resize", {"file": file_arg("photo_rotated.jpg"), "params": {"max": "big"}})
    assert params["result"]["content"][0]["text"] == "The resize settings weren't valid. Reload the page and try again."
    assert call("cutout", {})["error"]["code"] == -32602
    assert rpc(app, key, "resources/list").json()["error"]["code"] == -32601


def test_admins_choose_the_tools(app):
    switch(app, True, assistant_tools_off=["resize"], disabled_tools=["split"])
    key = new_key(app)
    names = {t["name"] for t in rpc(app, key, "tools/list").json()["result"]["tools"]}
    assert "resize" not in names and "split" not in names and "compress" in names
    r = rpc(app, key, "tools/call", {"name": "resize", "arguments": {"file": file_arg("photo_rotated.jpg")}}).json()["result"]
    assert r["isError"] is True and r["content"][0]["text"] == "Your IT team hasn't allowed assistants to use Resize."
    as_(app, "admin-2026", "Ada Admin")
    assert app.post("/api/admin/settings", json={"assistants": True, "assistant_tools_off": ["nope"]}).status_code == 400


def test_switching_off_keeps_keys_and_switching_on_restores_them(app):
    switch(app, True)
    key = new_key(app)
    switch(app, False)
    assert app.get("/api/health").json()["assistants"] is False
    assert rpc(app, key, "ping").status_code == 403
    assert len(app.get("/api/admin/assistants").json()["keys"]) == 1
    switch(app, True)
    assert rpc(app, key, "ping").status_code == 200


def test_removing_keys(app):
    switch(app, True)
    jo = new_key(app)
    kid = app.get("/api/assistants").json()["keys"][0]["id"]
    assert app.post(f"/api/assistants/keys/{kid}/remove").status_code == 200
    assert rpc(app, jo, "ping").status_code == 401
    a, b = new_key(app, "Jo", "one"), new_key(app, "Al", "two")
    as_(app, "admin-2026", "Ada Admin")
    assert app.post("/api/admin/assistants/remove-all").json() == {"removed": 2}
    assert rpc(app, a, "ping").status_code == rpc(app, b, "ping").status_code == 401


def test_a_name_is_needed_and_keys_are_limited(app):
    switch(app, True)
    as_(app, "pilot-2026", "Jo")
    assert app.post("/api/assistants/keys", json={"name": "  "}).status_code == 400
    for i in range(10):
        assert app.post("/api/assistants/keys", json={"name": f"k{i}"}).status_code == 200
    r = app.post("/api/assistants/keys", json={"name": "one more"})
    assert r.status_code == 400 and "up to 10 keys" in r.json()["detail"]


def test_big_files_are_refused(app):
    switch(app, True, max_mb=1)
    key = new_key(app)
    # A fixed 1.2 MB: over the 1 MB limit, well under the request cap (random noise varied around the cap: flaky).
    big = b"\x89PNG\r\n\x1a\n" + bytes(1_200_000)
    r = rpc(app, key, "tools/call", {"name": "compress", "arguments": {"file": {"name": "big.png", "data": base64.b64encode(big).decode()}}})
    assert r.json()["result"]["content"][0]["text"] == "This file is over 1 MB. Try a smaller one."
