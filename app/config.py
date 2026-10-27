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
    clamd: str = field(default_factory=lambda: os.environ.get("FILEMILL_CLAMD", "").strip())
    scan: str = field(default_factory=lambda: os.environ.get("FILEMILL_SCAN", "auto").strip().lower())
    audit: bool = field(default_factory=lambda: _bool("FILEMILL_AUDIT", True))
    metrics: bool = field(default_factory=lambda: _bool("FILEMILL_METRICS", True))
    # Header a trusted sign-in proxy sets to the user's name (FM-073). Empty: no user in the audit log.
    user_header: str = field(default_factory=lambda: os.environ.get("FILEMILL_USER_HEADER", "").strip())
    # Optional link to a full editor for power users (FM-082), e.g. a self-hosted PdfCraft or Stirling-PDF.
    editor_url: str = field(default_factory=lambda: os.environ.get("FILEMILL_EDITOR_URL", "").strip())
    editor_label: str = field(default_factory=lambda: os.environ.get("FILEMILL_EDITOR_LABEL", "").strip() or "Advanced editor")
    scan_timeout_s: float = 30.0
    job_timeout_s: float = 60.0
    sweep_every_s: float = 300.0

    @property
    def max_bytes(self) -> int:
        return self.max_mb * 1024 * 1024

    def validate(self) -> None:
        """Refuse to start with settings that can't work. Scanner settings are checked by scan_required."""
        if self.editor_url and not self.editor_url.lower().startswith(("https://", "http://")):
            raise ConfigError(f"FILEMILL_EDITOR_URL must start with https:// or http://, not {self.editor_url!r}.")

    @property
    def scan_required(self) -> bool:
        """Whether every upload must pass ClamAV. `auto` means: yes when deployed or when clamd is configured."""
        if self.scan not in {"auto", "required", "off"}:
            raise ConfigError(f"FILEMILL_SCAN must be auto, required or off, not {self.scan!r}.")
        if self.scan == "off":
            return False
        required = self.scan == "required" or self.deployed or bool(self.clamd)
        if required and not self.clamd:
            raise ConfigError(
                "Malware scanning is required (FILEMILL_DEPLOYED or FILEMILL_SCAN=required) but FILEMILL_CLAMD isn't set. "
                "Point it at clamd, e.g. FILEMILL_CLAMD=tcp://clamav:3310, or set FILEMILL_SCAN=off for local development."
            )
        return required


class ConfigError(RuntimeError):
    pass


def load() -> Settings:
    return Settings()
