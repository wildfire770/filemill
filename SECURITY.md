# Security

## Reporting a problem

Please report security problems privately, not in a public issue: use **Report a vulnerability** on the repository's
Security tab (GitHub private vulnerability reporting). Say what you found, how to reproduce it and which version or
commit you ran. You'll get an answer within a week; fixes for confirmed problems ship as a new version and are noted
in the [changelog](CHANGELOG.md).

Only the latest version is supported. Companies running FileMill should follow new versions (the [install guide](docs/install.md#6-upgrades) covers upgrading).

## How FileMill protects files

- **Every upload is scanned** by ClamAV before anything reads it, and refused if the scanner is down or the file is too big for it (fails closed). Required when deployed. [configuration](docs/configuration.md#malware-scanning)
- **Files are identified by their bytes**, not their names, and checked against size and pixel limits before any library opens them.
- **Each job runs in its own worker process** with a memory cap, a CPU cap, a time limit that kills it, and no network access, so a malformed file can't take the server down or reach out. [operations](docs/operations.md#worker-processes)
- **The container is locked down**: read-only filesystem, uploads in a RAM-backed `/tmp`, no Linux capabilities, no privilege escalation, a non-root user and a process limit.
- **Nothing is kept for long**: uploads and results are deleted after an hour by default, or as soon as the result is sent back in no-retention mode. Job history never holds file names or contents.
- **The page can only load FileMill's own files** (a strict Content-Security-Policy, no inline scripts), and can't be framed by other sites.
- **Sign-in** uses the company directory or a trial password; passwords are never stored or logged, sessions are signed, and repeated wrong passwords lock that name out for 15 minutes. Admin pages are checked on the server. [ADR 0005](docs/decisions/0005-sign-in.md)
- **No outbound calls** from FileMill itself: it only talks to the services IT points it at (the directory, ClamAV). Pictures dragged in from other websites are fetched by the person's browser, not the server.
- **Supply chain**: published images carry an SBOM and build provenance and are signed with cosign; Dependabot proposes dependency updates. PyMuPDF's optional layout component (`onnxruntime`, which bundles telemetry) is excluded.

## Accessibility

Accessibility problems are bugs too: see the [accessibility statement](docs/accessibility.md).
