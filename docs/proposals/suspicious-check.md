# Proposal: Check and report a suspicious file or link (IK-012)

- **Status:** proposed feature, **not approved** for implementation or employee use. Captured 2026-10-27 in the [idea kit](../ideas.md).
- **Scope note:** this does not change FileMill's current conversion scope. No check described here proves an item is safe, and nothing in FileMill may claim it does.

## Purpose

Give employees a simple way to check whether a file or link matches known threats, understand the limits of that check, and report suspicious items through the company's approved Security route.

This is a separate workflow from scanning uploads before conversion. Both may use ClamAV, but a successful converter-upload scan must not be presented as a file-safety verdict.

## Delivery gates

1. **Discovery:** confirm with Security how employees currently report suspicious links and attachments, which data classifications may be submitted, and whether a self-service check would improve that process.
2. **Approval:** have Security approve the feature's owner, result wording, escalation route, retention, feed selection and any external data sharing. Verify business-use terms for each feed or API.
3. **Platform readiness:** don't expose the feature until FileMill has the authentication, user authorization, upload limits, isolated processing, temporary storage, deletion and monitoring required for its company-hosted pilot (backlog FM-073, FM-092, FM-049b, FM-099).

## Proposed first release: link lookup

- Accept pasted `http` and `https` URLs as text only. Display the parsed hostname prominently so users can spot misleading domains.
- Compare the URL against an approved, locally refreshed phishing list, such as Phishing.Database. Evaluate URLhaus separately for known malware-download URLs; it doesn't cover phishing.
- Don't open the link, follow redirects, fetch its contents, or send it to a third party in this release.
- Record the feed source and last successful refresh. If a feed is stale or unavailable, report the check as incomplete rather than treating the URL as clear.
- Provide a prominent **Report to Security** action using the existing approved channel. Agree with Security on what, if anything, FileMill passes into that report.

## Possible second release: file check

- Accept only Security-approved file types and sizes. Hold uploads in isolated temporary storage; don't render, preview, convert, execute, or offer them for download as part of the check.
- Run a locally managed ClamAV scan. Distinguish detection, no detection, and scan failed/incomplete.
- Delete the uploaded file on the approved schedule, including after failures and interrupted jobs.
- Consider a SHA-256 lookup against an approved known-malware source only after reviewing its terms and data policy. Don't automatically submit files to public analysis services. A hash with no match is not evidence that a file is safe.
- Route detections and uncertain cases according to Security's procedure. FileMill must not invent its own incident-response queue or disposition rules.

## Employee-facing results

Use these states for both workflows:

| State | What the page says |
| --- | --- |
| **Known threat found** | Names the source and advises the user not to open the item; offers the approved reporting action. |
| **No known threat found** | Says exactly which checks completed and when, and states: "This does not mean the item is safe." |
| **Check incomplete** | States which check failed or was unavailable; offers the reporting action. |

Never display "Safe", "Clean", or a green approval badge. Never recommend opening a suspicious item solely because it has no match.

## Out of scope

- Automatically browsing suspicious sites or following redirects.
- Uploading employee files or full URLs to VirusTotal, urlscan.io, or another public scanner.
- Sandboxing or detonating files.
- Replacing endpoint protection, browser protection, email filtering, or Security review.
- Automatically blocking domains or resolving incidents.

## Validation before employee rollout

Test with Security-approved benign and known-malicious examples, plus malformed URLs, lookalike hostnames, private/tokenized links, stale feeds, scan timeouts, oversized files and failed deletion. Confirm that users understand "no known threat found" is not permission to open. Obtain Security sign-off on the reporting handoff and employee-facing text.

## Priority

Keep this behind FileMill's existing company-hosted pilot prerequisites. Start with the link lookup only if discovery confirms a gap in the current reporting process.

## Notes on fit with FileMill today (added when captured)

- **Outbound calls:** FileMill promises "no outbound network calls". Refreshing the phishing and URLhaus lists needs a download from somewhere. To keep the promise, IT would mirror the feeds internally (like IK-009 does for ClamAV definitions) and FileMill would read only the local copy. The ClamAV container's own `freshclam` updates are already outside FileMill itself.
- **Existing ClamAV wording:** today a blocked upload says "This file was blocked because it contains malware", and a clean scan says nothing at all. That stays true: the converter never tells people a file is safe, which matches this proposal's rule.
- **Separate retention:** the "deleted after 1 hour" promise applies to conversions. This feature would follow the schedule Security approves instead, and the page copy would need to say so.
