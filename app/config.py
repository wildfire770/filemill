"""Settings read once from the environment. See docs/configuration.md."""
import os
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    return default if v is None else v.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    v = os.environ.get(name, "").strip()
    return int(v) if v else default


@dataclass(frozen=True)
class Settings:
    max_mb: int = field(default_factory=lambda: _int("FILEMILL_MAX_MB", 50))
    max_pixels: int = field(default_factory=lambda: _int("FILEMILL_MAX_PIXELS", 80_000_000))
    ttl_min: int = field(default_factory=lambda: _int("FILEMILL_TTL_MIN", 60))
    tmp: Path = field(default_factory=lambda: Path(os.environ.get("FILEMILL_TMP") or tempfile.gettempdir()) / "filemill")
    deployed: bool = field(default_factory=lambda: _bool("FILEMILL_DEPLOYED", False))
    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(o.strip() for o in os.environ.get("FILEMILL_CORS_ORIGINS", "").split(",") if o.strip())
    )
    job_timeout_s: float = 60.0
    sweep_every_s: float = 300.0

    @property
    def max_bytes(self) -> int:
        return self.max_mb * 1024 * 1024


def load() -> Settings:
    return Settings()
