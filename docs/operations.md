# Operations: audit log and metrics

What FileMill records about its own use (backlog FM-098 and FM-072), for IT and for deciding what to build next. Code: `app/audit.py`.

**Privacy rule:** FileMill never records file names, file contents, or anything read from inside a file. The audit log records what kind of job ran, how big it was and how it went.

## Audit log

One JSON line per `POST /api/...` request, written to standard output (so `docker logs`, Loki, Splunk, Elastic or Azure Monitor can collect it). Health checks, metrics and the page itself are not logged. Switch it off with `FILEMILL_AUDIT=false`.

```json
{"rid":"3f9c2a1b7d4e","user":"jdoe@corp.example.com","action":"convert","target":"png","kinds":["heic"],"files":1,"bytes_in":2481771,"bytes_out":5310442,"ts":"2026-10-27T14:03:12.481Z","status":200,"result":"ok","ms":812}
{"rid":"a0b1c2d3e4f5","action":"combine","target":"pdf","kinds":["jpg"],"files":2,"bytes_in":3022111,"ts":"2026-10-27T14:05:40.102Z","status":415,"result":"error","ms":95,"error":"FileMill can't read this kind of file yet."}
```

| Field | Meaning |
| --- | --- |
| `ts` | When the request finished, UTC |
| `rid` | Request id; the same value is in the `X-Request-Id` response header, so a user's error can be matched to its line |
| `user` | The signed-in user ([sign-in](configuration.md#sign-in)); with sign-in off, the value of the `FILEMILL_USER_HEADER` header when set (left out otherwise). For `sign-in`, the name that was tried |
| `action` | `convert`, `tool`, `combine`, `branding` and `settings` (admin changes; target says which), `sign-in` (target is the mode; failed attempts are `error` with status 401, 403 or 429; the password is never logged), `preview` (thumbnail when a file is added), `thumbs` (PDF page organizer) or `find` (Redact PDF: page pictures and suggested marks; the words searched for are never logged) |
| `target` | Output format (`convert`), tool id (`tool`), or `pdf` (`combine`). Left out when the request named an unknown format or tool |
| `kinds` | Detected type of each upload (`heic`, `pdf`, `jpg`…), from the file's bytes |
| `files`, `bytes_in` | Number and total size of uploads |
| `bytes_out` | Size of the result, when there is one |
| `status`, `result` | HTTP status, and `ok` (below 400) or `error` |
| `error` | The error message as the user saw it, minus any file name, at most 200 characters |
| `ms` | Time taken, including upload and malware scan |

Malware blocks also log the ClamAV signature name with the request id, on a separate line (never the file name).

## Job history

With sign-in on, every audit record is also written to `history.db` (SQLite) in `FILEMILL_DATA_DIR`, with the same fields and the same privacy rule. It powers "Your recent jobs" (everyone: their own last 20 `convert`, `tool` and `combine` jobs) and, for admins, Usage (7 or 30 days: jobs, failures, people, space saved, jobs per tool) and the Audit log (latest 200 records, "Problems" for failures only, Export CSV with everything kept). Records older than `FILEMILL_HISTORY_DAYS` (30) are deleted hourly. The file can be deleted at any time; FileMill starts a new one. Each copy of FileMill keeps its own history unless they share the volume.

## Metrics

`GET /api/metrics` returns counters in Prometheus text format, counted since the process started. Switch it off with `FILEMILL_METRICS=false`. It contains no user names or file details, but block it at the proxy if you'd rather staff couldn't see it.

| Metric | Labels | Use |
| --- | --- | --- |
| `filemill_jobs_total` | `action`, `target`, `result` | Which tools and formats people use, and how often they fail |
| `filemill_errors_total` | `action`, `status` | Failure types (413 too big, 415 unknown type, 422 damaged/locked, 504 timeout) |
| `filemill_input_files_total` | `kind` | Which file types arrive (e.g. how many iPhone photos) |
| `filemill_bytes_in_total`, `filemill_bytes_out_total`, `filemill_bytes_saved_total` | none | Volume, and space saved by compress and resize |
| `filemill_job_seconds_total` | none | Total processing time |
| `filemill_start_time_seconds` | none | Process start, to spot restarts |

Prometheus scrape config:

```yaml
scrape_configs:
  - job_name: filemill
    metrics_path: /api/metrics
    static_configs:
      - targets: ["filemill:8000"]
```

Counters reset when the container restarts; Prometheus handles that. To answer questions like "how many PDF merges this month?", use `increase(filemill_jobs_total{action="combine",result="ok"}[30d])`, or count audit lines in your log system. A ready-made "licences saved" report is idea IK-002.
