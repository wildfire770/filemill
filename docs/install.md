# Installing FileMill

For IT teams putting FileMill on a company server. FileMill is one container with no database and nothing to back up. Optionally, ClamAV runs as a second container.

## 1. Try it (one command)

```
docker run -d --name filemill -p 8000:8000 --restart unless-stopped ghcr.io/wildfire770/filemill:latest
```

Open `http://<server>:8000`. This is fine for a trial with non-sensitive files. The page says "Prototype" until `FILEMILL_DEPLOYED=true`, and there's no malware scanning yet.

> The image is published to GitHub Container Registry by `.github/workflows/image.yml` when a version tag (`v1.0.0`) is pushed. While the repository is private, the image is private too: sign in with `docker login ghcr.io` using a token that can read packages, or build it yourself with `docker build -t filemill .` from a checkout.

## 2. Run it for real

Save this as `docker-compose.yml` on the server. It runs FileMill, ClamAV and Caddy (for HTTPS) together:

```yaml
services:
  filemill:
    image: ghcr.io/wildfire770/filemill:1        # pin a major version; see "Upgrades"
    environment:
      FILEMILL_DEPLOYED: "true"                  # "Runs on company servers" copy; requires a scanner
      FILEMILL_CLAMD: tcp://clamav:3310          # every upload is scanned; if ClamAV is down, uploads are refused
      # FILEMILL_USER_HEADER: X-Forwarded-User   # once a sign-in proxy sets it (see section 4)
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

All settings are environment variables; the full list is in [configuration.md](configuration.md). The usual ones:

| Variable | Default | Change it when |
| --- | --- | --- |
| `FILEMILL_DEPLOYED` | `false` | Always `true` on a company server |
| `FILEMILL_CLAMD` | empty | Always set on a company server |
| `FILEMILL_MAX_MB` | `50` | Staff need bigger files (raise ClamAV's `StreamMaxLength` and the proxy limit to match) |
| `FILEMILL_USER_HEADER` | empty | A sign-in proxy passes the user's name (section 4) |
| `FILEMILL_AUDIT` / `FILEMILL_METRICS` | `true` | You don't want the audit log or `/api/metrics` |

## 4. Sign-in

FileMill doesn't have its own accounts. Put your company's existing sign-in in front of it with a proxy, such as oauth2-proxy or Authelia for Entra ID, Google or Okta, or Windows authentication in IIS. Then set `FILEMILL_USER_HEADER` to the header that proxy fills in, and the audit log records who ran each job.

Make sure the proxy **overwrites** that header on every request, so users can't send their own. Ready-made recipes and an option to refuse requests without a user are backlog FM-073.

## 5. Logs and monitoring

- **Audit log:** one JSON line per job on the container's output (`docker compose logs filemill`). It never includes file names or contents. Format: [operations.md](operations.md).
- **Metrics:** `GET /api/metrics` in Prometheus format (jobs per tool and format, failures, bytes saved). If you don't want people to see it, block `/api/metrics` at the proxy.
- **Health:** `GET /api/health` (the container healthcheck uses it).

## 6. Upgrades

FileMill keeps nothing that needs migrating:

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
- [ ] Audit lines appear in your log system
- [ ] (Optional) sign-in proxy in front and `FILEMILL_USER_HEADER` set
