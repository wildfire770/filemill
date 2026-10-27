"""Sign-in (FM-073). FILEMILL_AUTH picks the mode:

- off:   no sign-in (the default; fine on a trusted network or behind a proxy that already signs people in).
- trial: a pilot before the directory is connected. People type their name and a shared trial password; a second
         password makes them an admin. Names are taken on trust, so this is for trials, not production.
- ldap:  the company directory (Active Directory or any LDAP server) checks the username and password. Membership of
         FILEMILL_LDAP_ADMIN_GROUP makes an admin; FILEMILL_LDAP_ALLOWED_GROUP, when set, limits who may sign in at all.

Sessions are signed cookies (HMAC-SHA256), so there's no session store and several copies of FileMill can share them
when they share FILEMILL_SECRET_KEY. Passwords are never stored or logged. Contract in docs/api.md."""
import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import ssl
import threading
import time
from dataclasses import dataclass

from . import errors
from .config import Settings

log = logging.getLogger("filemill.auth")
COOKIE = "filemill_session"
# Usernames go into LDAP filters and DNs, so only plain characters are accepted (this also rules out injection).
USERNAME = re.compile(r"^[A-Za-z0-9._@\\-]{1,128}$")
TRIAL_NAME = re.compile(r"^[^\x00-\x1f<>\"\\]{2,60}$")


@dataclass(frozen=True)
class User:
    name: str       # the login name, or the name typed in trial mode; what the audit log records
    display: str    # what the page shows
    admin: bool
    via: str        # "trial" or "ldap"

    def public(self) -> dict:
        return {"name": self.name, "display": self.display, "admin": self.admin, "via": self.via}


class Sessions:
    """Signed, expiring session tokens: base64url(json).base64url(hmac)."""

    def __init__(self, secret: bytes, hours: float) -> None:
        self.secret = secret
        self.ttl = int(hours * 3600)

    def _sign(self, body: bytes) -> str:
        return base64.urlsafe_b64encode(hmac.new(self.secret, body, hashlib.sha256).digest()).decode().rstrip("=")

    def issue(self, user: User, now: float | None = None) -> str:
        exp = int(now if now is not None else time.time()) + self.ttl
        body = base64.urlsafe_b64encode(json.dumps({"n": user.name, "d": user.display, "a": user.admin, "v": user.via, "e": exp},
                                                   separators=(",", ":")).encode()).rstrip(b"=")
        return f"{body.decode()}.{self._sign(body)}"

    def read(self, token: str | None, now: float | None = None) -> User | None:
        if not token or token.count(".") != 1:
            return None
        body, sig = token.split(".")
        if not hmac.compare_digest(sig, self._sign(body.encode())):
            return None
        try:
            d = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
            if d["e"] < (now if now is not None else time.time()):
                return None
            return User(str(d["n"]), str(d["d"]), bool(d["a"]), str(d["v"]))
        except (ValueError, KeyError, TypeError):
            return None


class Throttle:
    """After 5 failed sign-ins for one username, or 50 from one address (many staff can share a proxy address), within 15 minutes, refuse for 15 minutes.
    Protects the directory too: repeated failures could otherwise lock the person's real account."""

    def __init__(self, per_user: int = 5, per_ip: int = 50, window_s: float = 900) -> None:
        self.limits = {"u": per_user, "ip": per_ip}
        self.window = window_s
        self.fails: dict[tuple[str, str], list[float]] = {}
        self._lock = threading.Lock()

    def _recent(self, key: tuple[str, str], now: float) -> list[float]:
        times = [t for t in self.fails.get(key, []) if now - t < self.window]
        self.fails[key] = times
        return times

    def blocked(self, user: str, ip: str, now: float | None = None) -> bool:
        now = now if now is not None else time.monotonic()
        with self._lock:
            return len(self._recent(("u", user.lower()), now)) >= self.limits["u"] or len(self._recent(("ip", ip), now)) >= self.limits["ip"]

    def failed(self, user: str, ip: str, now: float | None = None) -> None:
        now = now if now is not None else time.monotonic()
        with self._lock:
            for key in (("u", user.lower()), ("ip", ip)):
                self._recent(key, now).append(now)

    def succeeded(self, user: str) -> None:
        with self._lock:
            self.fails.pop(("u", user.lower()), None)


def secret_for(settings: Settings) -> bytes:
    if settings.secret_key:
        return settings.secret_key.encode()
    # Only reached when not deployed (config.validate requires a key when deployed): sessions end on restart.
    log.warning("FILEMILL_SECRET_KEY isn't set: using a random key, so everyone is signed out when FileMill restarts")
    return secrets.token_bytes(32)


def check(settings: Settings, username: str, password: str) -> User:
    username = (username or "").strip()
    if not username or not password:
        raise errors.sign_in_failed(settings.auth)
    if settings.auth == "trial":
        return _trial(settings, username, password)
    if settings.auth == "ldap":
        return _ldap(settings, username, password)
    raise errors.FileMillError(404, "Not found.")


def _trial(settings: Settings, name: str, password: str) -> User:
    name = " ".join(name.split())
    if not TRIAL_NAME.match(name):
        raise errors.trial_name()
    pw = password.encode()
    if settings.trial_admin_password and hmac.compare_digest(pw, settings.trial_admin_password.encode()):
        return User(name, name, True, "trial")
    if hmac.compare_digest(pw, settings.trial_password.encode()):
        return User(name, name, False, "trial")
    raise errors.sign_in_failed("trial")


# --- LDAP -------------------------------------------------------------------------------------------------------

def _server(settings: Settings):
    import ldap3

    tls = ldap3.Tls(validate=ssl.CERT_REQUIRED, ca_certs_file=settings.ldap_ca_file or None)
    return ldap3.Server(settings.ldap_url, use_ssl=settings.ldap_url.lower().startswith("ldaps://"), tls=tls,
                        connect_timeout=5, get_info=ldap3.NONE)


def connect(server, user: str | None, password: str | None, starttls: bool):
    """A bound connection, or None when the directory says the username or password is wrong. Tests replace this."""
    import ldap3

    conn = ldap3.Connection(server, user=user, password=password, receive_timeout=10, raise_exceptions=False)
    if starttls:
        conn.open()
        if not conn.start_tls():
            raise errors.directory_down()
    # Can't reach the server: bind() raises an LDAPException, which the caller turns into "directory down".
    return conn if conn.bind() else None


def _first(entry: dict, *names: str) -> str:
    for n in names:
        v = entry.get(n)
        if isinstance(v, list):
            v = v[0] if v else None
        if v:
            return str(v)
    return ""


def _norm_dn(dn: str) -> str:
    return ",".join(part.strip() for part in dn.lower().split(","))


def _ldap(settings: Settings, username: str, password: str) -> User:
    if not USERNAME.match(username):
        raise errors.sign_in_failed("ldap")
    try:
        import ldap3
        from ldap3.core.exceptions import LDAPException
        from ldap3.utils.conv import escape_filter_chars
    except ImportError:
        raise errors.directory_down()
    try:
        server = _server(settings)
        attrs = ["displayName", "cn", "mail", "memberOf"]
        flt = settings.ldap_user_filter.replace("{user}", escape_filter_chars(username))
        if settings.ldap_bind_dn:
            # Search-then-bind: a service account finds the person's entry, then their own password is checked.
            svc = connect(server, settings.ldap_bind_dn, settings.ldap_bind_password, settings.ldap_starttls)
            if svc is None:
                log.error("FILEMILL_LDAP_BIND_DN couldn't sign in to the directory: check the service account")
                raise errors.directory_down()
            svc.search(settings.ldap_base_dn, flt, ldap3.SUBTREE, attributes=attrs, size_limit=2)
            found = [e for e in svc.response or [] if e.get("type") == "searchResEntry"]
            if len(found) != 1:
                raise errors.sign_in_failed("ldap")
            user_dn, entry = found[0]["dn"], found[0]["attributes"]
            conn = connect(server, user_dn, password, settings.ldap_starttls)
            if conn is None:
                raise errors.sign_in_failed("ldap")
            look = svc
        else:
            # Direct bind: the username fits a template, e.g. {user}@corp.example.com (Active Directory) or a DN.
            user_dn = settings.ldap_user_template.replace("{user}", username)
            conn = connect(server, user_dn, password, settings.ldap_starttls)
            if conn is None:
                raise errors.sign_in_failed("ldap")
            entry = {}
            if settings.ldap_base_dn:
                conn.search(settings.ldap_base_dn, flt, ldap3.SUBTREE, attributes=attrs, size_limit=2)
                found = [e for e in conn.response or [] if e.get("type") == "searchResEntry"]
                if len(found) == 1:
                    user_dn, entry = found[0]["dn"], found[0]["attributes"]
            look = conn

        def member(group: str) -> bool:
            if not group:
                return False
            if settings.ldap_nested_groups and settings.ldap_base_dn:
                # Active Directory's "in chain" rule also finds membership through nested groups.
                look.search(settings.ldap_base_dn, f"(&(distinguishedName={escape_filter_chars(user_dn)})"
                                                   f"(memberOf:1.2.840.113556.1.4.1941:={escape_filter_chars(group)}))",
                            ldap3.SUBTREE, attributes=["cn"], size_limit=1)
                return any(e.get("type") == "searchResEntry" for e in look.response or [])
            groups = entry.get("memberOf") or []
            return _norm_dn(group) in {_norm_dn(g) for g in ([groups] if isinstance(groups, str) else groups)}

        admin = member(settings.ldap_admin_group)
        if settings.ldap_allowed_group and not admin and not member(settings.ldap_allowed_group):
            raise errors.not_allowed()
        return User(username, _first(entry, "displayName", "cn") or username, admin, "ldap")
    except LDAPException as e:
        # One line, not a traceback: if a domain controller is down, every sign-in would log one.
        log.warning("sign-in couldn't use the directory at %s: %s: %s", settings.ldap_url, type(e).__name__, e)
        raise errors.directory_down()
