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
    # Sign-in (FM-073): off, trial or ldap. See app/auth.py and docs/configuration.md.
    auth: str = field(default_factory=lambda: os.environ.get("FILEMILL_AUTH", "off").strip().lower())
    secret_key: str = field(default_factory=lambda: os.environ.get("FILEMILL_SECRET_KEY", "").strip())
    session_hours: int = field(default_factory=lambda: _int("FILEMILL_SESSION_HOURS", 10))
    trial_password: str = field(default_factory=lambda: os.environ.get("FILEMILL_TRIAL_PASSWORD", ""))
    trial_admin_password: str = field(default_factory=lambda: os.environ.get("FILEMILL_TRIAL_ADMIN_PASSWORD", ""))
    ldap_url: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_URL", "").strip())
    ldap_user_template: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_USER_TEMPLATE", "").strip())
    ldap_bind_dn: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_BIND_DN", "").strip())
    ldap_bind_password: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_BIND_PASSWORD", ""))
    ldap_base_dn: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_BASE_DN", "").strip())
    ldap_user_filter: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_USER_FILTER", "").strip() or "(sAMAccountName={user})")
    ldap_admin_group: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_ADMIN_GROUP", "").strip())
    ldap_allowed_group: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_ALLOWED_GROUP", "").strip())
    ldap_nested_groups: bool = field(default_factory=lambda: _bool("FILEMILL_LDAP_NESTED_GROUPS", False))
    ldap_starttls: bool = field(default_factory=lambda: _bool("FILEMILL_LDAP_STARTTLS", False))
    ldap_ca_file: str = field(default_factory=lambda: os.environ.get("FILEMILL_LDAP_CA_FILE", "").strip())
    # Job history for "Your recent jobs" and the admin views (FM-099); kept only while sign-in is on. 0 days = off.
    data_dir: Path = field(default_factory=lambda: Path(os.environ.get("FILEMILL_DATA_DIR") or Path(tempfile.gettempdir()) / "filemill-data"))
    history_days: int = field(default_factory=lambda: _int("FILEMILL_HISTORY_DAYS", 30))
    # Company branding (FM-094): see app/branding.py.
    brand_name: str = field(default_factory=lambda: os.environ.get("FILEMILL_BRAND_NAME", ""))
    brand_color: str = field(default_factory=lambda: os.environ.get("FILEMILL_BRAND_COLOR", ""))
    brand_strip: str = field(default_factory=lambda: os.environ.get("FILEMILL_BRAND_STRIP", ""))
    brand_logo: str = field(default_factory=lambda: os.environ.get("FILEMILL_BRAND_LOGO", ""))
    # Each job in its own process with memory and CPU caps (FM-092): "process" (default), or "thread" for local
    # development and the tests. See app/worker.py.
    isolation: str = field(default_factory=lambda: os.environ.get("FILEMILL_ISOLATION", "process").strip().lower())
    job_memory_mb: int = field(default_factory=lambda: _int("FILEMILL_JOB_MEMORY_MB", 3072))
    # Fair use (FM-115): per person, jobs at once and jobs a minute (editable on the Settings tab); server-wide, jobs
    # running at once (one per CPU by default; the rest wait their turn).
    user_jobs_at_once: int = field(default_factory=lambda: _int("FILEMILL_USER_JOBS_AT_ONCE", 2))
    user_jobs_per_min: int = field(default_factory=lambda: _int("FILEMILL_USER_JOBS_PER_MIN", 120))
    max_jobs: int = field(default_factory=lambda: _int("FILEMILL_MAX_JOBS", os.cpu_count() or 2))
    scan_timeout_s: float = 30.0
    job_timeout_s: float = 60.0
    # Text recognition (FM-059, FM-112) reads every scanned page, so it gets longer.
    ocr_timeout_s: float = field(default_factory=lambda: float(_int("FILEMILL_OCR_TIMEOUT_S", 300)))
    sweep_every_s: float = 300.0

    @property
    def max_bytes(self) -> int:
        return self.max_mb * 1024 * 1024

    def validate(self) -> None:
        """Refuse to start with settings that can't work. Scanner settings are checked by scan_required."""
        if self.editor_url and not self.editor_url.lower().startswith(("https://", "http://")):
            raise ConfigError(f"FILEMILL_EDITOR_URL must start with https:// or http://, not {self.editor_url!r}.")
        from .branding import BrandError, load as load_brand
        try:
            load_brand(self.brand_name, self.brand_color, self.brand_strip, self.brand_logo)
        except BrandError as e:
            raise ConfigError(str(e))
        if not 1 <= self.user_jobs_at_once <= 10 or not 10 <= self.user_jobs_per_min <= 1000 or not 1 <= self.max_jobs <= 256:
            raise ConfigError("Fair-use limits: FILEMILL_USER_JOBS_AT_ONCE 1–10, FILEMILL_USER_JOBS_PER_MIN 10–1000, FILEMILL_MAX_JOBS 1–256.")
        if self.isolation not in {"process", "thread"}:
            raise ConfigError(f"FILEMILL_ISOLATION must be process or thread, not {self.isolation!r}.")
        if not 256 <= self.job_memory_mb <= 65536:
            raise ConfigError("FILEMILL_JOB_MEMORY_MB must be between 256 and 65536.")
        if not 0 <= self.history_days <= 3650:
            raise ConfigError("FILEMILL_HISTORY_DAYS must be between 0 (off) and 3650.")
        if self.auth not in {"off", "trial", "ldap"}:
            raise ConfigError(f"FILEMILL_AUTH must be off, trial or ldap, not {self.auth!r}.")
        if self.auth == "off":
            return
        if self.secret_key and len(self.secret_key) < 32:
            raise ConfigError("FILEMILL_SECRET_KEY must be at least 32 characters (e.g. the output of `openssl rand -hex 32`).")
        if self.deployed and not self.secret_key:
            raise ConfigError("Sign-in on a deployed server needs FILEMILL_SECRET_KEY, so people stay signed in across restarts.")
        if not 1 <= self.session_hours <= 24 * 30:
            raise ConfigError("FILEMILL_SESSION_HOURS must be between 1 and 720.")
        if self.auth == "trial":
            if len(self.trial_password) < 8:
                raise ConfigError("FILEMILL_AUTH=trial needs FILEMILL_TRIAL_PASSWORD (at least 8 characters).")
            if self.trial_admin_password and (len(self.trial_admin_password) < 8 or self.trial_admin_password == self.trial_password):
                raise ConfigError("FILEMILL_TRIAL_ADMIN_PASSWORD must be at least 8 characters and differ from the trial password.")
        if self.auth == "ldap":
            if not self.ldap_url.lower().startswith(("ldap://", "ldaps://")):
                raise ConfigError("FILEMILL_AUTH=ldap needs FILEMILL_LDAP_URL, e.g. ldaps://dc1.corp.example.com.")
            if not self.ldap_user_template and not (self.ldap_bind_dn and self.ldap_base_dn):
                raise ConfigError("Set FILEMILL_LDAP_USER_TEMPLATE (e.g. {user}@corp.example.com), or FILEMILL_LDAP_BIND_DN, "
                                  "FILEMILL_LDAP_BIND_PASSWORD and FILEMILL_LDAP_BASE_DN to look people up.")
            if self.ldap_user_template and "{user}" not in self.ldap_user_template:
                raise ConfigError("FILEMILL_LDAP_USER_TEMPLATE must contain {user}.")
            if "{user}" not in self.ldap_user_filter:
                raise ConfigError("FILEMILL_LDAP_USER_FILTER must contain {user}.")
            if (self.ldap_admin_group or self.ldap_allowed_group) and not (self.ldap_base_dn or self.ldap_bind_dn):
                raise ConfigError("Group checks need FILEMILL_LDAP_BASE_DN, so FileMill can read the person's groups.")
            if self.deployed and self.ldap_url.lower().startswith("ldap://") and not self.ldap_starttls:
                raise ConfigError("Passwords would cross the network unencrypted. Use ldaps:// or set FILEMILL_LDAP_STARTTLS=true.")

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
