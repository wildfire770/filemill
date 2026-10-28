from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(autouse=True)
def _own_data_dir(tmp_path: Path, monkeypatch):
    """Every test gets its own data folder, so saved branding or job history never leaks between tests (or from a dev run)."""
    monkeypatch.setenv("FILEMILL_DATA_DIR", str(tmp_path / "data"))
    # Jobs run in-process in the tests (fast); tests/test_worker.py checks the worker processes themselves.
    monkeypatch.setenv("FILEMILL_ISOLATION", "thread")


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(tmp=tmp_path / "work", data_dir=tmp_path / "data")


@pytest.fixture
def client(settings: Settings):
    with TestClient(create_app(settings)) as c:
        yield c


def fixture(name: str) -> Path:
    return FIXTURES / name


def upload(client: TestClient, url: str, name: str, data: dict | None = None, *, as_name: str | None = None):
    with fixture(name).open("rb") as fh:
        return client.post(url, files={"file": (as_name or name, fh)}, data=data or {})
