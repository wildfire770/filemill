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

## Fixed limits

| Limit | Value |
| --- | --- |
| Per-job timeout | 60 s |
| Cleanup sweep interval | 5 min |
| Minimum per-file display time (front end) | 450 ms |
