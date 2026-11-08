# Configuration

All settings are environment variables, read once at startup in `app/config.py`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_MAX_MB` | `50` | Upload limit per file (413 above this) |
| `FILEMILL_MAX_PIXELS` | `80000000` | Decompression-bomb guard; sets `Image.MAX_IMAGE_PIXELS` |
| `FILEMILL_TTL_MIN` | `60` | Minutes before results are deleted. The page promises "Deleted after 1 hour", so don't raise this without changing the copy |
| `FILEMILL_TMP` | system temp | Working directory for uploads and results |
| `FILEMILL_DEPLOYED` | `false` | `true` switches the copy from "Prototype" to "Runs on company servers" |
| `FILEMILL_CORS_ORIGINS` | empty | Comma-separated origins. **Dev only**; production is same-origin |
| `FILEMILL_CLAMD` | empty | ClamAV daemon address: `tcp://host:3310` or `unix:///path/clamd.sock` |
| `FILEMILL_AUDIT` | `true` | One JSON line per job on stdout, never file names ([operations.md](operations.md)) |
| `FILEMILL_METRICS` | `true` | `GET /api/metrics` in Prometheus format; `false` returns 404 |
| `FILEMILL_EDITOR_URL` | empty | Link to a full editor for power users (e.g. a self-hosted PdfCraft or Stirling-PDF), shown as a card in Tools that opens in a new tab. Must start with `https://` or `http://`, or the app won't start |
| `FILEMILL_EDITOR_LABEL` | `Advanced editor` | The card's title (up to 40 characters) |
| `FILEMILL_USER_HEADER` | empty | Header a trusted sign-in proxy sets to the user's name, e.g. `X-Forwarded-User`; recorded as `user` in the audit log when FileMill's own sign-in is off. Only set it when the proxy overwrites that header on every request |
| `FILEMILL_DATA_DIR` | system temp `/filemill-data` (`/data` in the image) | Where FileMill keeps what must outlive a job: job history (`history.db`), polls and their answers (`polls.db`, `polls.key`), secret links (`secrets.db`, ciphertext only), saved settings and branding. Mount a volume here |
| `FILEMILL_HISTORY_DAYS` | `30` | How long job history is kept for "Your recent jobs" and the admin views; `0` keeps none. Only kept while sign-in is on |
| `FILEMILL_SCAN` | `auto` | `auto`: scan when deployed or when `FILEMILL_CLAMD` is set. `required`: always scan. `off`: never (local development only) |

## Fair use

So one person's big batch, script or ten open tabs can't slow FileMill down for everyone (FM-115):

| Variable | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_MAX_JOBS` | number of CPUs | Jobs running at once on this server; more wait their turn (no error) |
| `FILEMILL_USER_JOBS_AT_ONCE` | `2` | Per person, jobs at once (1–10). Editable on the Admin page |
| `FILEMILL_USER_JOBS_PER_MIN` | `120` | Per person, jobs a minute (10–1000), counting picture previews and the Create tools' live previews. Editable on the Admin page |

Jobs are Convert, Edit, the Check area's file and email checks, and every Create tool made on the server (FM-115; Check and Create were added 2026-11-04). Over a per-person limit the server answers 429 with `Retry-After`, and the page waits and carries on by itself (for up to about a minute), so a batch slows down rather than failing. "Per person" means someone signed in, or named by a sign-in proxy (`FILEMILL_USER_HEADER`). Without either there's no per-person limit, because everyone behind the same proxy would otherwise share one allowance; the server-wide limit still applies.

## Worker processes

| Variable | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_ISOLATION` | `process` | `process`: each job in its own capped worker process with no network ([operations](operations.md#worker-processes)). `thread`: in the server process (local development, tests) |
| `FILEMILL_OCR_TIMEOUT_S` | `300` | Time limit for the jobs that use text recognition: Searchable PDF and Copy text (FM-059, FM-112), Business card to a contact and Receipts to an expense pack (FM-139, FM-140); other jobs keep the 60 s limit |
| `FILEMILL_JOB_MEMORY_MB` | `3072` | Address-space cap per worker (256–65536). A worker starts at about 850 MB, so this leaves about 2.2 GB for the file |

## Sign-in

`FILEMILL_AUTH` turns sign-in on ([ADR 0005](decisions/0005-sign-in.md)). With it on, every `/api/` call except health, metrics and the sign-in calls needs a session; the page shows a sign-in card instead of the converter. Bad combinations stop the app at start-up with a message saying what to fix.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_AUTH` | `off` | `off`, `trial` or `ldap` |
| `FILEMILL_SECRET_KEY` | random per start | Signs session cookies; at least 32 characters (`openssl rand -hex 32`). **Required when deployed**, and the same on every copy behind a load balancer. Changing it signs everyone out |
| `FILEMILL_SESSION_HOURS` | `10` | How long a sign-in lasts (1–720) |
| `FILEMILL_TRIAL_PASSWORD` | empty | `trial`: the shared password (8+ characters). People type their name, taken on trust |
| `FILEMILL_TRIAL_ADMIN_PASSWORD` | empty | `trial`: a second password that signs people in as admins. Must differ from the trial password |
| `FILEMILL_LDAP_URL` | empty | `ldap`: e.g. `ldaps://dc1.corp.example.com`. Plain `ldap://` needs `FILEMILL_LDAP_STARTTLS=true` when deployed |
| `FILEMILL_LDAP_USER_TEMPLATE` | empty | Direct bind: how a username becomes a bind name, with `{user}`. Active Directory: `{user}@corp.example.com`; OpenLDAP: `uid={user},ou=people,dc=example,dc=com` |
| `FILEMILL_LDAP_BIND_DN`, `FILEMILL_LDAP_BIND_PASSWORD` | empty | Search-then-bind instead: a read-only service account that finds the person's entry |
| `FILEMILL_LDAP_BASE_DN` | empty | Where to look people up (needed for search-then-bind, display names and groups), e.g. `ou=Staff,dc=corp,dc=example,dc=com` |
| `FILEMILL_LDAP_USER_FILTER` | `(sAMAccountName={user})` | How to find a person; `(uid={user})` for OpenLDAP. Usernames may only contain letters, digits and `. _ @ \ -` |
| `FILEMILL_LDAP_ADMIN_GROUP` | empty | Group DN whose members are admins (Usage and Audit log) |
| `FILEMILL_LDAP_ALLOWED_GROUP` | empty | When set, only members (and admins) may sign in |
| `FILEMILL_LDAP_NESTED_GROUPS` | `false` | Active Directory only: count membership through nested groups |
| `FILEMILL_LDAP_STARTTLS` | `false` | Upgrade an `ldap://` connection with StartTLS |
| `FILEMILL_LDAP_CA_FILE` | empty | CA certificate (PEM) for the directory's TLS certificate, if it isn't from a public CA. Certificates are always verified |

## Settings admins change on the page

With sign-in on, admins have **Admin** in the account menu (FM-125): one page with sections (Overview, Tools & formats, Files & privacy, People & limits, Passwords, AI assistants, Branding, Usage & savings, Polls & secret links, Audit log) and one save bar with Undo. Each value overrides the environment setting of the same name, which stays the default; **Reset to defaults** goes back to the environment. Saved as `settings.json` in `FILEMILL_DATA_DIR`, checked on the server, admin-only, audited, and applied at once without a restart.

| On the page | Environment default | Notes |
| --- | --- | --- |
| Tools on or off | all on | Switched-off tools disappear from Edit, the tool cards and Ctrl+K search, and the server refuses them (403) |
| Convert to (formats on or off) | all on | Same, for output formats |
| Upload limit per file | `FILEMILL_MAX_MB` | 1–500 MB. The web server in front must allow it too |
| Don't keep anything on the server | off | No-retention mode: each job's upload and result are deleted as soon as the result is sent back |
| Keep results on the server for | `FILEMILL_TTL_MIN` | 5–1440 minutes; the sweep runs every 5 minutes |
| Keep recent results in people's browsers | on | The last hour's results, in that browser only, cleared on sign-out. Switched off automatically when no-retention is switched on (it can be switched back) |
| Keep job history for | `FILEMILL_HISTORY_DAYS` | 1–3650 days |
| A sign-in lasts | `FILEMILL_SESSION_HOURS` | 1–720 hours, for new sign-ins |
| Advanced editor link and name | `FILEMILL_EDITOR_URL`, `FILEMILL_EDITOR_LABEL` | http(s) only |
| Jobs at once / a minute, per person | `FILEMILL_USER_JOBS_AT_ONCE`, `FILEMILL_USER_JOBS_PER_MIN` | 1–10 and 10–1000 ([fair use](#fair-use)) |
| AI assistants on or off, and which tools they may use | none: page only | Off by default ([ADR 0006](decisions/0006-mcp.md)); needs sign-in on |
| Seat prices for "Licences saved" (PDF editor, picture editor, currency) | none: page only | 0–10000 a person a month; empty means no estimate in money; the currency defaults to `$` (FM-109). The currency also sets the Create tools' money format, Letter or A4 for receipt packs, and how receipt dates are read (03/04 is March 4 with `$`) |
| Notice for everyone | none: page only | A line at the top of every page until cleared (e.g. an upgrade tonight); people can hide it for themselves |
| Password rules (shortest length, capitals, small letters, numbers, symbols, passphrases allowed) | none: page only | Create a password follows them and shows them as a note (FM-121) |
| Your company's email domains | none: page only | Up to 20. "Is this email real?" warns when a colleague's name comes from a personal address |
| Your offices | none: page only | Up to 12, one per line as `City=Area/Zone` (e.g. `London=Europe/London`). "Make a calendar invite" shows the time in each (FM-129) |
| Company holidays | none: page only | Up to 100 dates (`2026-12-25`). "Write an out-of-office" skips them when it works out the day someone is back (FM-128) |
| Open polls per person | none: page only | 1–500, default 50 (FM-141) |
| Keep polls for at most | none: page only | 1–365 days after closing, default 365; lowers every poll's own choice |
| Guests can answer polls | none: page only | Off. When on, a poll's maker can let people answer without signing in (needs sign-in on) |
| Secret links last at most | none: page only | 1–90 days, default 90 (FM-142) |

Not on the page, on purpose: the secret key, directory and trial passwords, ClamAV, and deployed mode stay in the environment.

## Branding

Make FileMill look like the company's own tool ([FM-094](backlog.md), mock 6b).

**Admins set this on the page:** with sign-in on, the Admin page has a **Branding** section (company name, main colour, strip text, logo upload, a live preview with the readability checks, Save and Reset to defaults). Changes apply to everyone at once, with no restart, and are saved as `branding.json` and `brand-logo.png` in `FILEMILL_DATA_DIR`. Uploaded logos must be PNG, JPG or WEBP (no SVG, which can carry script) and are re-saved as a PNG of at most 400 px.

The settings below are the **defaults** IT starts from, and what "Reset to defaults" goes back to. Without sign-in they're the only way to brand FileMill. All optional; bad values stop the app at start-up with a message.

| Variable | Default | Meaning |
| --- | --- | --- |
| `FILEMILL_BRAND_NAME` | empty | Company name (up to 40 characters): page title, the strip ("Acme Equipment · file tools") and the footer |
| `FILEMILL_BRAND_COLOR` | empty (FileMill's Ink purple) | Main colour, e.g. `#0E6E6B`. Buttons use it exactly; everything derived from it is checked against WCAG AA (below) |
| `FILEMILL_BRAND_LOGO` | empty | Path to a logo file inside the container (SVG, PNG, JPG or WEBP, under 512 KB), shown beside the FileMill wordmark. Mount it, e.g. `./acme.svg:/brand/acme.svg:ro` |
| `FILEMILL_BRAND_STRIP` | `{name} · file tools` | The text at the top left of every page (up to 60 characters) |

How the main colour is made readable (`app/branding.py`; each change is logged at start-up):

- **Buttons** keep the exact colour. If white text on it is below 4.5:1, buttons use dark text instead.
- **Links and highlighted text** are darkened in small steps until they reach 4.5:1 on the page's light backgrounds.
- **Dark mode** lightens the colour until it reaches 4.5:1 on the dark backgrounds.
- **The header band** is a dark shade of the colour that white text reads on at 7:1 or better.
- **Greys and dark-mode surfaces** (backgrounds, borders, muted text, the light text on the band) are tinted slightly towards the main colour instead of FileMill's purple, with body text at 7:1 and muted text at 4.5:1 on every surface.

## Malware scanning

Every upload is streamed to ClamAV before anything else reads it, including the file-type check. Infected files get 422 and are deleted at once. The scan **fails closed**: if clamd is unreachable, times out (30 s) or gives anything but a clean verdict, the upload is refused with 503 and deleted.

The app **won't start** when scanning is required (`FILEMILL_DEPLOYED=true` or `FILEMILL_SCAN=required`) and `FILEMILL_CLAMD` isn't set. On a deployed server, `FILEMILL_SCAN=off` is the only way past that, and it logs a warning.

clamd's `StreamMaxLength` (100 MB by default) must be at least the upload limit (`FILEMILL_MAX_MB`, or the admin's Settings value). A bigger upload can't be scanned, so it's refused (fail closed) with 413 `This file is too big for the virus scanner, so it wasn't accepted. Try a smaller file, or ask IT to raise the scanner's limit.` FileMill tells this apart from a scanner that's down by pinging clamd when it hangs up mid-upload; the Admin page (Files & privacy) reminds admins of the limit. Blocked uploads are logged with the request id and the signature name, never the file name.

## Fixed limits

| Limit | Value |
| --- | --- |
| Per-job timeout | 60 s (the 504 is sent on time; the worker thread can't be stopped, see FM-092) |
| Malware scan timeout | 30 s |
| Cleanup sweep interval | 5 min |
| Files per combine | 50 (and the request may not declare more than 50 × `FILEMILL_MAX_MB`) |
| Pages in the PDF page organizer | 300 |
| Watermark text / PDF password | 24 characters / 8–128 characters |
| Minimum per-file display time (front end) | 450 ms (not for Rename files, which is instant) |
| Create PDFs (`/api/create/pdf`) | 2 MB of form data; 300 names (certificates, cards and badges); 1–1,000 labels; 60 rows or slots on a sheet |
| Business cards | 25 photos at a time (front end), one request each |
| Receipt packs | 50 receipts; the whole request up to 10 × `FILEMILL_MAX_MB` (the page shrinks photos to 2000 px first) |
