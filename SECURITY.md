# Security policy

FileMill handles company files, so security reports are taken seriously and handled privately.

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting: on this repository, open the **Security** tab and
choose **Report a vulnerability**. Only the maintainers can see the report.

Please include:

- what an attacker could do, and what they need (signed in or not, admin or not);
- the FileMill version or commit, and how it's deployed (Docker image, ClamAV on or off, sign-in mode);
- the smallest steps or request that show it. Use a made-up file, never a real company file.

## What happens next

- We aim to acknowledge a report within **5 working days** and to agree a fix and a disclosure date with you.
- Fixes go into `main` and the next release; the advisory credits you unless you'd rather not be named.
- FileMill is maintained by volunteers, so there is no bug bounty.

## Supported versions

Until version 1.0, only the latest release (and `main`) gets security fixes.

## In scope, and not

In scope: the FileMill server (`app/`), the page (`web/`), the Docker image and its defaults.

Out of scope: how a particular company configures its own servers (for example running without the ClamAV scanner or
without HTTPS, which the [install guide](docs/install.md) warns against), and problems in third-party components that
are already fixed upstream (please report those upstream; we'll update the dependency).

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
