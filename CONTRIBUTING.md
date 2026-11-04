# Contributing to FileMill

Thanks for helping. FileMill is for non-technical office staff and the IT teams who run it, so the bar for a change is
"would someone who has never heard of a file format understand it?" as much as "does it work?".

## Ways to help

- **Report a bug:** [open an issue](../../issues/new/choose) with what you did, what you expected and what happened. Don't
  attach company files; a made-up file that shows the problem is perfect.
- **Suggest an idea:** ideas go in the [idea kit](docs/ideas.md) first, with the fit test at its top. Open an issue to
  discuss one before building it.
- **Fix something:** issues labelled `good first issue` are a good start. For anything bigger, say in the issue what you
  plan, so nobody builds the same thing twice.
- **Security problems:** please don't open an issue. See [SECURITY.md](SECURITY.md).

## Running it

Python 3.12 with [uv](https://docs.astral.sh/uv/), and Node for the browser tests. The details are in
[docs/development.md](docs/development.md); in short:

```
uv sync
uv run uvicorn app.main:app --reload        # http://localhost:8000

uv run python -m pytest -q                  # server tests
cd e2e && npm install && npx playwright install chromium && npx playwright test   # browser tests
```

## Rules a change must keep

- **No outbound network calls.** The server talks only to the services IT points it at (the directory, ClamAV). Anything
  that needs the internet doesn't belong in FileMill.
- **Plain words.** Messages say what happened and what to do next, with no jargon. User-facing text lives in the page and
  in `app/errors.py`, and [docs/api.md](docs/api.md) lists every error exactly as people see it.
- **Never "safe" for links and files.** The Check area's best answer is "No known problems found"
  ([why](docs/proposals/suspicious-check.md)).
- **No file names or contents in logs.** The audit log records the kind of job, sizes and the result only.
- **Desktop only, accessible.** Keyboard, 200% zoom and screen readers matter; phone layouts don't
  ([accessibility statement](docs/accessibility.md)).
- **Tests with the change.** A server test for server code, a Playwright test for anything on the page.

## Pull requests

1. Branch from `main`, keep the change focused, and update the docs it touches ([docs/README.md](docs/README.md) says which
   document owns what), plus [CHANGELOG.md](CHANGELOG.md) if users or IT would notice it.
2. Run both test suites; CI runs them too.
3. Describe what changed and why, with a screenshot for anything visible.

By contributing you agree that your contribution is licensed under the project's licence,
[AGPL-3.0](LICENSE), and you confirm you have the right to submit it.

Everyone taking part agrees to the [code of conduct](CODE_OF_CONDUCT.md).
