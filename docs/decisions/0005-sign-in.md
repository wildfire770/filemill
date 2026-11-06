# 0005: FileMill signs people in itself (LDAP or trial), before SSO

- **Status:** accepted (backlog FM-073); refines the "sign-in proxy only" plan in mock 6a
- **Date:** 2026-10-27

## Context

The plan in mock 6a and the backlog was that FileMill would never handle logins: a proxy such as oauth2-proxy or Authelia would sign people in with Entra ID, Google or Okta, and pass the user's name in a header. That is still the best end state, but it needs IT to stand up and maintain a separate proxy before anyone can try FileMill with real names.

The maintainer asked for something that works sooner: sign-in against the company directory (most small and mid-size companies have Active Directory, which speaks LDAP), or a trial mode for a pilot, with SSO later.

## Decision

`FILEMILL_AUTH` chooses the mode:

| Mode | Who it's for | How it checks people |
| --- | --- | --- |
| `off` (default) | Local use, or behind a proxy that already signs people in | Doesn't; the audit log can still take a name from `FILEMILL_USER_HEADER` |
| `trial` | A pilot before the directory is connected | A shared trial password; people type their name, taken on trust. A second password makes an admin |
| `ldap` | Production without a proxy | The directory checks the username and password (direct bind, or search-then-bind with a service account); groups decide admins and, optionally, who may sign in |

- **Sessions** are HMAC-signed cookies (`HttpOnly`, `SameSite=Lax`, `Secure` when deployed) holding the name, display name, admin flag and expiry. There is no session store, so several copies of FileMill can share sessions through `FILEMILL_SECRET_KEY`. Signing out clears the cookie; a stolen cookie stays valid until it expires (`FILEMILL_SESSION_HOURS`, default 10), which is the usual trade-off for stateless sessions.
- **Passwords** are never stored or logged. LDAP passwords must travel encrypted when deployed (`ldaps://` or StartTLS), and empty passwords are refused before reaching the directory (many servers treat them as an anonymous bind that "succeeds").
- **Brute force:** 5 failures for one username, or 50 from one address, within 15 minutes block further tries for 15 minutes. This also protects people's real directory accounts from being locked out by repeated guesses.
- **Library:** `ldap3` (pure Python, LGPL-3.0), loaded only in `ldap` mode.
- **SSO later:** a `header` mode can trust a proxy's user and group headers. The audit log already reads `FILEMILL_USER_HEADER`, so this is a small addition when a company wants Entra ID or Okta.

## Consequences

- FileMill now has security-sensitive code of its own (`app/auth.py`): it is covered by tests for forged and expired cookies, the lockout, LDAP injection, empty passwords, wrong service accounts and an unreachable directory.
- Trial mode trusts typed names, so its audit log is only as honest as the people in the pilot. The page says so, and the server logs a warning if it runs on a deployed server.
- Job history (FM-099) can now say who ran what, because there is a signed-in user.
