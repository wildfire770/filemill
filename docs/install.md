# Installing FileMill

For IT teams putting FileMill on a company server. FileMill is one container. Optionally, ClamAV runs as a second container.

**What it keeps:** uploads and results are temporary (deleted about an hour after they're made). With sign-in on, FileMill also keeps a small `/data` folder: the job history for "Your recent jobs" and the admin views (`history.db`, 30 days by default, never file names), and any branding an admin saved on the page (`branding.json`, `brand-logo.png`). Whether sign-in is on or not, it also holds polls and their answers (`polls.db`, deleted after each poll closes; 30 days by default) and secret links (`secrets.db`: only scrambled copies FileMill can't read, deleted once used up). Mount a volume there (the compose file below does) and include it in backups if you want to keep that history and branding; without it they're lost when the container is replaced, and FileMill falls back to the `FILEMILL_BRAND_*` defaults.

## 1. Try it (one command)

```
docker run -d --name filemill -p 8000:8000 --restart unless-stopped ghcr.io/wildfire770/filemill:latest
```

Open `http://<server>:8000`. This is fine for a trial with non-sensitive files. The page says "Prototype" until `FILEMILL_DEPLOYED=true`, and there's no malware scanning yet.

> **Not published yet.** `.github/workflows/image.yml` publishes the image to GitHub Container Registry when a version tag (`v1.0.0`) is pushed, but no version has been tagged, so `ghcr.io/wildfire770/filemill` doesn't exist yet. Until then, build it from a checkout: `docker build -t filemill .`, and use `filemill` in place of the image name below. Once published, a private repository's image is private too: sign in with `docker login ghcr.io` using a token that can read packages.

## 2. Run it for real

Save this as `docker-compose.yml` on the server. It runs FileMill, ClamAV and Caddy (for HTTPS) together:

```yaml
services:
  filemill:
    image: ghcr.io/wildfire770/filemill:1        # pin a major version; see "Upgrades"
    environment:
      FILEMILL_DEPLOYED: "true"                  # "Runs on company servers" copy; requires a scanner
      FILEMILL_CLAMD: tcp://clamav:3310          # every upload is scanned; if ClamAV is down, uploads are refused
      # FILEMILL_AUTH, FILEMILL_SECRET_KEY …      # sign-in (see section 4)
    volumes:
      - filemill-data:/data                       # job history, saved branding and settings (see the top of this guide)
    # Locked down (FM-092): nothing in the image can be changed, uploads live in a RAM-backed /tmp, no Linux
    # capabilities, no privilege escalation, a cap on processes. Each job also runs in its own capped worker.
    read_only: true
    tmpfs:
      - /tmp:size=2g,mode=1777
    cap_drop: [ALL]
    security_opt: ["no-new-privileges:true"]
    pids_limit: 256
    depends_on:
      clamav:
        condition: service_healthy
    restart: unless-stopped

  clamav:
    image: clamav/clamav:1.4
    volumes:
      - clamav-db:/var/lib/clamav
    healthcheck:
      test: ["CMD", "clamdcheck.sh"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 300s
    restart: unless-stopped

  caddy:
    image: caddy:2
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
    restart: unless-stopped

volumes:
  filemill-data:
  clamav-db:
  caddy-data:
```

And a `Caddyfile` next to it:

```
filemill.corp.example.com {
    tls internal                 # Caddy's own certificate authority; or use your company certificate:
    # tls /certs/filemill.crt /certs/filemill.key
    request_body {
        max_size 210MB           # Combine sends several files in one request (50 MB each by default); raise it if staff combine many large files
    }
    reverse_proxy filemill:8000 {
        transport http {
            read_timeout 90s     # jobs can take up to 60 s
        }
    }
}
```

Then `docker compose up -d`. The first start takes 3–5 minutes while ClamAV downloads its virus definitions; FileMill waits for it. Check with:

```
docker compose ps                                   # all three "healthy" / "running"
curl -k https://filemill.corp.example.com/api/health   # "scan": {"enabled": true, "ok": true}
```

Test the scanner with the harmless [EICAR test file](https://www.eicar.org/download-anti-malware-testfile/). FileMill should refuse it with "This file was blocked because it contains malware."

### Using your own reverse proxy instead of Caddy

Whatever sits in front of FileMill needs three settings:

| Setting | Why | nginx | IIS (URL Rewrite + ARR) |
| --- | --- | --- | --- |
| Request body limit ≥ 210 MB | Combining sends several files at once (FileMill itself accepts up to 50 × `FILEMILL_MAX_MB` per combine) | `client_max_body_size 210m;` | `maxAllowedContentLength="220200960"` in `requestFiltering` |
| Read timeout ≥ 90 s | A job can take up to 60 s | `proxy_read_timeout 90s;` | ARR proxy timeout 90 s |
| Forward the client address | So the web server's access log shows the real address | `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` | ARR does this by default |

Uvicorn only trusts `X-Forwarded-*` headers from `127.0.0.1` unless `FORWARDED_ALLOW_IPS` is set; set it to the proxy's address (or `*` when nothing but the proxy can reach FileMill). Either way, don't publish port 8000 directly to users: only the proxy should reach it.

## 3. Settings you may want

IT sets FileMill up with environment variables; the full list is in [configuration.md](configuration.md). Admins can change the branding on the page afterwards (the environment values are then just the defaults), and more settings will move onto the page (backlog FM-102). The usual ones:

| Variable | Default | Change it when |
| --- | --- | --- |
| `FILEMILL_DEPLOYED` | `false` | Always `true` on a company server |
| `FILEMILL_CLAMD` | empty | Always set on a company server |
| `FILEMILL_MAX_MB` | `50` | Staff need bigger files (raise ClamAV's `StreamMaxLength` and the proxy limit to match) |
| `FILEMILL_AUTH` | `off` | You want people to sign in (section 4) |
| `FILEMILL_BRAND_NAME`, `FILEMILL_BRAND_COLOR`, `FILEMILL_BRAND_LOGO` | empty | It should look like the company's own tool ([branding](configuration.md#branding)) |
| `FILEMILL_USER_HEADER` | empty | A sign-in proxy passes the user's name (section 4) |
| `FILEMILL_AUDIT` / `FILEMILL_METRICS` | `true` | You don't want the audit log or `/api/metrics` |

**Office documents.** The image includes LibreOffice (without its desktop) and fonts with the same widths as Calibri, Cambria, Arial and Times, so Word, Excel and PowerPoint files turn into PDFs that keep their layout. Fonts a company has bought (or Microsoft's own) aren't included: copy them into the image (`/usr/share/fonts/truetype/company/`) if documents use them. To leave LibreOffice out (about 450 MB smaller), build with `--build-arg OFFICE=false`; the Office job then says it isn't set up. Each document gets its own LibreOffice profile in the job folder and runs inside the job's memory and time limits; a conversion is stopped just before the job time limit (60 seconds; everyday documents take about a second).

**Text recognition languages.** The image reads English. For more, build it with the Debian language packages, e.g. `docker build --build-arg OCR_LANGS="tesseract-ocr-eng tesseract-ocr-deu tesseract-ocr-fra" .`; each language is roughly 5–15 MB, and people pick the languages on the page. Text recognition also reads business cards and receipts (Create); without Tesseract those two tools show "Not set up on this server".

## 4. Sign-in

FileMill has no accounts of its own. Pick one of these ([ADR 0005](decisions/0005-sign-in.md); every setting is in [configuration.md](configuration.md#sign-in)):

**A pilot, before the directory is connected.** People type their name and a trial password you give them; a second password makes someone an admin. Names are taken on trust, so use it for the pilot only.

```yaml
      FILEMILL_AUTH: trial
      FILEMILL_TRIAL_PASSWORD: pick-something-long
      FILEMILL_TRIAL_ADMIN_PASSWORD: something-else-long
      FILEMILL_SECRET_KEY: <output of openssl rand -hex 32>
```

**Active Directory (or any LDAP server).** People use their normal work username and password. A read-only service account is the most flexible:

```yaml
      FILEMILL_AUTH: ldap
      FILEMILL_LDAP_URL: ldaps://dc1.corp.example.com
      FILEMILL_LDAP_BIND_DN: CN=svc-filemill,OU=Service Accounts,DC=corp,DC=example,DC=com
      FILEMILL_LDAP_BIND_PASSWORD: <service account password>
      FILEMILL_LDAP_BASE_DN: OU=Staff,DC=corp,DC=example,DC=com
      FILEMILL_LDAP_ADMIN_GROUP: CN=FileMill Admins,OU=Groups,DC=corp,DC=example,DC=com
      FILEMILL_LDAP_ALLOWED_GROUP: CN=FileMill Users,OU=Groups,DC=corp,DC=example,DC=com   # optional
      FILEMILL_SECRET_KEY: <output of openssl rand -hex 32>
```

Without a service account, set `FILEMILL_LDAP_USER_TEMPLATE: "{user}@corp.example.com"` instead of the bind settings (keep `FILEMILL_LDAP_BASE_DN` for display names and groups). If the domain controllers use an internal CA, mount its certificate and set `FILEMILL_LDAP_CA_FILE`. Test with one account first: a wrong setting shows "FileMill can't reach the company directory right now" and logs the reason.

Five wrong passwords for one username lock that name out of FileMill for 15 minutes, before the directory's own lockout policy is reached.

**Single sign-on (Entra ID, Okta, Google) later.** Keep `FILEMILL_AUTH=off`, put a sign-in proxy such as oauth2-proxy or Authelia in front, and set `FILEMILL_USER_HEADER` to the header it fills in, so the audit log records who ran each job. Make sure the proxy **overwrites** that header on every request. Admin views behind a proxy need a `header` mode that also reads groups (not built yet).

With sign-in on, mount a volume at `/data` (the compose file does) so the job history survives upgrades.

## 5. Logs and monitoring

- **Audit log:** one JSON line per job on the container's output (`docker compose logs filemill`). It never includes file names or contents. Format: [operations.md](operations.md).
- **Metrics:** `GET /api/metrics` in Prometheus format (jobs per tool and format, failures, bytes saved). If you don't want people to see it, block `/api/metrics` at the proxy.
- **Health:** `GET /api/health` (the container healthcheck uses it).

## 6. Upgrades

The job history and saved branding in `/data` carry over as they are (FileMill creates or updates its tables on start), so keep the volume:

```
docker compose pull && docker compose up -d
```

Results in progress are lost (people re-run them), so upgrade outside busy hours. Pin a major version tag (`:1`) to get fixes without surprises, and read the [changelog](../CHANGELOG.md) before moving to a new major version.

## 7. Sizing

These are estimates, not load-test results:

| Users | FileMill | With ClamAV |
| --- | --- | --- |
| Up to about 100 staff | 2 CPU, 2 GB RAM | add 3 GB RAM |
| Up to about 500 staff | 4 CPU, 4 GB RAM | add 3 GB RAM |

What drives it: each job works on one file at a time, and a very large photo (the 80-megapixel limit) can briefly use about 1 GB of memory. Everyday photos and PDFs need far less. Disk: uploads and results live in `/tmp/filemill` inside the container and are deleted after 60 minutes, so budget about 2× `FILEMILL_MAX_MB` × the number of jobs per hour. For more capacity, run more copies behind the proxy. Nothing is shared between them, but a result must be downloaded from the copy that made it, so use sticky sessions.

## Go-live checklist

- [ ] `FILEMILL_DEPLOYED=true` and `FILEMILL_CLAMD` set; `/api/health` shows `"scan": {"enabled": true, "ok": true}`
- [ ] EICAR test file is refused
- [ ] HTTPS works with a certificate staff browsers trust
- [ ] A 50 MB file uploads through the proxy, and combining several files works
- [ ] Port 8000 isn't reachable except from the proxy
- [ ] The FileMill container keeps the hardening lines from the compose file above (`read_only`, `cap_drop`, `no-new-privileges`)
- [ ] Audit lines appear in your log system
- [ ] Sign-in chosen: `FILEMILL_AUTH` (`trial` for a pilot, `ldap` for production) with `FILEMILL_SECRET_KEY` set, or a sign-in proxy with `FILEMILL_USER_HEADER`
- [ ] With `ldap`: one test account signs in, an admin sees Usage and Audit log, a non-member of the allowed group is refused
