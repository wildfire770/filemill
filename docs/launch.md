# Going public: the launch checklist

The repository is **private** until the maintainer decides otherwise. This is what has to be true before the switch, what to
do on the day, and how to tell people. Prepared 2026-11-04 from GitHub's guidance and open-source launch guides (sources
at the end).

## Decisions for the maintainer first

1. **Your email is in every commit.** All commits so far carry the author address you use with git. Once public, anyone
   can read it. Choose one:
   - **Leave it.** Simplest; the address becomes public.
   - **Rewrite the history** to GitHub's no-reply address (`<id>+<username>@users.noreply.github.com`, shown under
     GitHub → Settings → Emails) with `git filter-repo --mailmap`, then force-push. Commit hashes change; nothing else
     links to them yet, so now is the cheapest time.
   - **Publish a fresh repository** with one starting commit, keeping this one private as the archive.

   Either way, for new commits: GitHub → Settings → Emails → "Keep my email addresses private", and
   `git config user.email "<id>+<username>@users.noreply.github.com"` in this repo.
2. **A contact for the code of conduct.** `CODE_OF_CONDUCT.md` has a marked placeholder. Use an address you're happy to
   publish (a project alias, not a personal inbox).
3. **The first version number.** The image workflow publishes on a `v*` tag. `v0.1.0` says "usable, still moving";
   `v1.0.0` promises stability.

## Already done (2026-11-04)

- [x] Privacy sweep: no secrets, keys, tokens or personal paths in the files or the history (the trial passwords in the
      tests are made-up fixtures). The maintainer's own Docker drive is mentioned only as the install script's default.
- [x] README as a launch page: one-line pitch, badges, an animated tour of the four areas, a two-line quick start, what
      it does, privacy and security, screenshots, the questions IT asks. Developer detail moved to
      [development.md](development.md).
- [x] Community files: [CONTRIBUTING.md](../CONTRIBUTING.md), [SECURITY.md](../SECURITY.md) (private reporting),
      [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) (Contributor Covenant 2.1), issue forms (bug, idea) with blank issues off,
      a pull request template.
- [x] A test workflow ([tests.yml](../.github/workflows/tests.yml)): both suites on every pull request (Dependabot's too)
      and on pushes to `main`. On a private repository it uses Actions minutes (about 6 per run).
- [x] Description and 14 topics set on GitHub (self-hosted, file-converter, pdf-tools, heic-converter, image-converter,
      pdf-redaction, ocr, phishing-detection, intranet, privacy-first, clamav, ldap, fastapi, docker).
- [x] Leftovers tidied (2026-11-05): one-person notes now say "the maintainer", no "while the project is private" text
      on the product page, an old working name removed, sample files and screenshots checked for camera, location and
      author metadata (none), `design/` explained in its own README.
- [x] Social preview card made: [img/social-preview.png](img/social-preview.png) (1280 × 640, under 1 MB).

## On the day, before the switch

- [ ] The decisions above made, and the code of conduct contact filled in.
- [ ] The latest Tests run is green (the README badge shows it).
- [ ] GitHub → Settings → General → **Social preview** → upload `docs/img/social-preview.png` (GitHub has no API for it).
- [ ] Settings → General → Features: keep **Issues** on; turn **Discussions** on if you want questions out of the issue
      list (then add a Discussions link to `.github/ISSUE_TEMPLATE/config.yml`).
- [ ] Settings → **Code security**: turn on **private vulnerability reporting** (SECURITY.md relies on it), **secret
      scanning** with push protection, and **Dependabot alerts**.
- [ ] Settings → Branches: protect `main` (pull requests, Tests must pass) once others contribute.
- [ ] Tag the first release (`git tag v0.1.0 && git push origin v0.1.0`) and check the image workflow publishes
      `ghcr.io/<owner>/filemill`, then make the package public too (Packages → filemill → Package settings), and update
      [install.md](install.md), which still says the image isn't published.
- [ ] Publish the demo site (Actions → Publish demo; Pages, source "GitHub Actions"; free once public) and put its
      address in the repository's **Website** field and the README.
- [ ] Settings → General → Danger zone → **Change visibility** → Public. Then read the live page as a visitor (signed out).

## Telling people

Advice from launch guides, as direction rather than rules:

- **r/selfhosted** first: share progress there before a bigger launch. New projects (under about three months old) may
  have to post in its new-project megathread; keep self-promotion under about a tenth of your posts.
- **Show HN** on Hacker News: "Show HN: FileMill – everyday file tools for office staff, on your own server". Post on a
  weekday morning US Eastern time, add a short "why I built this" comment within minutes, and answer every comment that
  day.
- **awesome-selfhosted** (the main directory of self-hosted software): it lists free software whose **first release is
  more than four months old**, with its licence and language. Submit through the awesome-selfhosted-data repository after
  the first release has aged four months (from a `v0.1.0` on 2026-11-10, that's 2027-03-10).
- **The product page** (`/about/` and the demo site) is the link to share with IT people; the GitHub page is for the
  people who'll install it.
- Keep a short video or GIF of a real job (an iPhone photo to JPG, a contract redacted) for posts; the README's tour GIF
  is a start.

## Sources

- GitHub Docs: [community health files](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file),
  [social media preview](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/customizing-your-repositorys-social-media-preview)
- [awesome-readme](https://github.com/matiassingers/awesome-readme), and the README and launch skills
  [good-readme](https://github.com/adewale/good-readme), [launch-kit](https://github.com/miraya-dev/launch-kit) and
  [open-source-launch](https://github.com/risingjerry/open-source-launch) (read, not installed)
- [awesome-selfhosted-data CONTRIBUTING.md](https://github.com/awesome-selfhosted/awesome-selfhosted-data/blob/master/CONTRIBUTING.md)
- OpenSSF Scorecard's [security policy](https://github.com/ossf/scorecard/security) (private reporting as the main channel)
- Launch guides: [daily.dev](https://daily.dev/blog/promote-open-source-project-step-by-step-launch-guide/),
  [saascity.io](https://saascity.io/where-to-promote-open-source-projects)
