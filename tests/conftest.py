from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(tmp=tmp_path / "work")


@pytest.fixture
def client(settings: Settings):
    with TestClient(create_app(settings)) as c:
        yield c


def fixture(name: str) -> Path:
    return FIXTURES / name


def upload(client: TestClient, url: str, name: str, data: dict | None = None, *, as_name: str | None = None):
    with fixture(name).open("rb") as fh:
        return client.post(url, files={"file": (as_name or name, fh)}, data=data or {})
