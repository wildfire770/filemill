<p align="center">
  <img src="web/logo.svg" width="72" height="72" alt="">
</p>

<h1 align="center">FileMill</h1>

<p align="center">
  <strong>Everyday file tools for office staff, on your own server.</strong><br>
  Convert, edit and check files, and make the small things people make in Word every week,<br>
  without sending company files to converter websites or buying PDF licences for everyone.
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-4B3FD6"></a>
  <a href="https://github.com/wildfire770/filemill/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/wildfire770/filemill/actions/workflows/tests.yml/badge.svg"></a>
  <img alt="Self-hosted with Docker" src="https://img.shields.io/badge/self--hosted-Docker-221E5C">
  <img alt="No outbound calls" src="https://img.shields.io/badge/outbound%20calls-none-3D4A17">
  <img alt="Python 3.12" src="https://img.shields.io/badge/python-3.12-4B3FD6">
</p>

<p align="center">
  <img src="docs/img/tour.gif" width="900" alt="A tour of FileMill's four areas: Convert, Edit, Check and Create, ending on a poll in present mode">
</p>

## Quick start

```
git clone https://github.com/wildfire770/filemill.git && cd filemill
docker compose up -d --build
```

Open http://localhost:8000. For a company server, with virus scanning, HTTPS and sign-in, follow the [install guide](docs/install.md).

## What it does

| | |
| --- | --- |
| **Convert** | iPhone photos (HEIC), PNG, JPG, WEBP, GIF, BMP, TIFF, ICO and PDF into each other, many files at once, with the best format suggested. Word, Excel and PowerPoint to PDF or a picture per page (LibreOffice, in the image). |
| **Edit** | Crop, resize, compress (to a size you choose), remove location data, adjust, blur faces, cut out, trace a logo to SVG, rename in bulk. PDFs: combine, reorder, split, compress, protect, **redact** (really removed), **sign**, make scans searchable, copy text. |
| **Check** | The questions staff send IT: *Is this message a scam? Is this email really from them? Is this link, file or QR code OK? Why won't this file open? What will the reader find in this document?* One plain verdict, the reasons, and a **Report to IT** button. Links and files are never called "safe". |
| **Create** | Polls and forms with live results and a present mode, secret links for passwords that delete themselves once read, passwords and themed passphrases, QR codes, out-of-office replies, calendar invites, notices, sign-in sheets, certificates, name badges, Avery barcode labels, charts, timelines, meeting backgrounds; business cards to Outlook contacts; receipt photos to an expense pack. In the company's colours. |

Plus an **Admin page** for IT: health in plain words, every setting (tools on or off, limits, retention, password rules, branding), usage and the money saved on licences, and an audit log that reads as sentences.

## Privacy and security, by design

- **Nothing leaves your network.** No outside converters, no tracking, no outbound calls. Many tools (scam checks, passwords, QR codes, charts) run entirely in the browser.
- **Every upload is virus-scanned** with ClamAV before anything reads it, and the scan fails closed.
- **Results are deleted after an hour** (or kept not at all), and the original is never changed.
- **Sign-in with the company directory** (LDAP / Active Directory), a trial password for pilots, or a sign-in proxy.
- **An audit log without file names**, Prometheus metrics, jobs in capped worker processes with no network, and (from the first release) signed images with an SBOM.

## Why FileMill

Most people at work only need simple things: turn an iPhone photo into something that opens, shrink a picture for email, crop a logo, combine a few scans into a PDF. Today that means installing a desktop tool on every computer, using outside converter websites (which sends company files to strangers), or buying PDF licences for features nobody uses.

Professional suites like Acrobat and Photoshop are mostly advanced features that everyday staff never touch. The 10% they do use (merge or sign a PDF, crop a photo, shrink a file) is often the whole reason a company pays for licences. FileMill delivers that 10%, made easy.

FileMill is one internal intranet site the company hosts itself. Everyone gets the same simple tools in the browser, nothing is installed on their computers, and files never leave company servers. The idea came from local, single-computer file tools such as filee.sh; FileMill offers the same convenience, centrally hosted for a whole business.

### What FileMill is not

- **Not a Photoshop or Acrobat replacement.** It does the handful of everyday jobs (convert, crop, shrink, combine, split, rearrange pages) and leaves the advanced 90% out on purpose. Power users keep their full editors.
- **Not a 1,000-format converter.** Tools like ConvertX and Transmute cover far more formats. FileMill covers the formats office staff actually meet (iPhone photos, scans, screenshots, PDFs) and does them well, with plain-language messages.
- **Not a file store.** Results are deleted after an hour, nothing is shared, and there are no folders or accounts inside FileMill. Sign-in uses the company directory (LDAP/Active Directory), a trial password for pilots, or a sign-in proxy.
- **Not a cloud service.** It runs on the company's own server, and files are never sent to an outside conversion service. (FileMill itself only talks to the services IT points it at, such as the company directory and ClamAV; a picture dragged in from another website is fetched by the person's browser, not the server.)

## Screenshots

| Convert | Check: is this message a scam? |
| --- | --- |
| ![The Convert page: drop files, common jobs and a first-visit welcome](docs/img/convert-light.png) | ![A scam message gets a calm "Don't click the link" verdict with the reasons](docs/img/check-light.png) |
| **Create** | **Redact a PDF (full-screen workspace)** |
| ![The Create page, its tools in groups](docs/img/create-light.png) | ![Redact PDF: found phone number, email and account number marked on the page](docs/img/redact-light.png) |
| **A poll in present mode** | **Share a secret link** |
| ![A poll shown full screen in a meeting: live results, a QR code to answer and the answer count](docs/img/poll-present.png) | ![Share a secret link: the secret, how long it lasts, an optional passphrase](docs/img/secret-light.png) |
| **PDF pages (dark theme)** | **Admin page (dark theme, company branding)** |
| ![PDF page cards with Rotate, Delete and Undo](docs/img/pdf-pages-dark.png) | ![The Admin overview: health in plain words, with sections on the left](docs/img/admin-dark.png) |

## Questions IT asks

**Is it really free?** Yes. AGPL-3.0, with no seats, tiers or usage caps. You run it on your own server.

**What does it need?** A Docker host. About 2 CPUs and 2 GB of memory for roughly 100 staff, plus about 1–3 GB for ClamAV. The image is about 1.6 GB with Word, Excel and PowerPoint conversion, or about 1 GB built without it. These are estimates, not load-test results.

**Which browsers?** Current desktop Chrome and Edge first. It's built for people at a desk; there's no phone layout. It aims for WCAG 2.2 AA ([accessibility statement](docs/accessibility.md)).

**Can we try it without installing anything?** The page runs in a limited "browser mode" without a server (common picture formats and the in-browser tools; nothing uploaded): add `?mode=browser` to the address.

**What isn't built yet?** Word, Excel and PowerPoint to PDF, video and audio, automatic background removal, a diagram maker and an email signature. See the [backlog](docs/backlog.md).

**How does it compare with Stirling-PDF, ConvertX and others?** See [docs/comparison.md](docs/comparison.md): FileMill does fewer things, for non-technical staff, with IT's needs (scanning, sign-in, audit) built in.

## Documentation

- [Install on a company server](docs/install.md) · [Configuration](docs/configuration.md) · [Operations](docs/operations.md)
- [Rolling it out to staff](docs/rollout/README.md): a one-page staff guide, an announcement, a browser favourites policy
- [Developing FileMill](docs/development.md): running from a checkout, tests, how it works today · [Architecture](docs/architecture.md) · [API](docs/api.md)
- Everything else: [docs/README.md](docs/README.md)

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately ([SECURITY.md](SECURITY.md)). Everyone taking part agrees to the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

FileMill is licensed under the [GNU Affero General Public License v3.0](LICENSE). Companies can use, self-host and modify it freely. If you offer a modified version to other people over a network, you must offer them its source. Third-party components and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Why AGPL: [ADR 0004](docs/decisions/0004-licence.md).
