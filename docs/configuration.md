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
| `FILEMILL_USER_HEADER` | empty | Header a trusted sign-in proxy sets to the user's name, e.g. `X-Forwarded-User`; recorded as `user` in the audit log. Only set it when the proxy overwrites that header on every request |
| `FILEMILL_SCAN` | `auto` | `auto`: scan when deployed or when `FILEMILL_CLAMD` is set. `required`: always scan. `off`: never (local development only) |

## Malware scanning

Every upload is streamed to ClamAV before anything else reads it, including the file-type check. Infected files get 422 and are deleted at once. The scan **fails closed**: if clamd is unreachable, times out (30 s) or gives anything but a clean verdict, the upload is refused with 503 and deleted.

The app **won't start** when scanning is required (`FILEMILL_DEPLOYED=true` or `FILEMILL_SCAN=required`) and `FILEMILL_CLAMD` isn't set. On a deployed server, `FILEMILL_SCAN=off` is the only way past that, and it logs a warning.

clamd's `StreamMaxLength` must be at least `FILEMILL_MAX_MB` (50 MB by default); larger uploads would otherwise be refused with 503. Blocked uploads are logged with the request id and the signature name, never the file name.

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
