# Plan: Polls and forms (FM-141)

A straw poll for business, asked for by the maintainer on 2026-11-07: "very customizable: private or public answers,
poll types, dates, forms, export, expiration, creative and sharable views, graphs, charts; very usable." It replaces
StrawPoll, Doodle, Mentimeter or Slido, and Microsoft or Google Forms for the everyday internal cases, with the answers
kept on the company's own server.

## What the research says (2026-11-07)

| Tool | What it does well that we take |
| --- | --- |
| **StrawPoll** | One question, seconds to make, a link to share. Duplicate-vote checking by person, cookie or none. |
| **Doodle** | Date slots answered Yes / **If need be** / No. A **limit per option** (e.g. 5 per training slot; "if need be" counts toward it). **Hidden poll**: voters don't see each other, the organiser does. |
| **Rallly** (open source, AGPL, self-hosted) | No account needed to vote; finalise a date and send the **calendar invite**. |
| **Mentimeter** | Word cloud (its most popular type), scales, ranking, open text, 100 points, 2×2 grid, quiz. **Present mode** with a big code and live results. |
| **Slido** | Live poll types (multiple choice, word cloud, open text, ranking, rating, survey); Q&A with upvotes and moderation; export after the session. |
| **Microsoft Forms** | Choice, Text, Rating, Date, Ranking, **Likert**, File upload, **Net Promoter Score** (0–10, promoters minus detractors); branching. |
| **Culture Amp, CultureMonkey** | **Anonymity thresholds**: no results for a group under a minimum (CultureMonkey: at least 3, dashboards default 5). |
| **RCVis, FairVote** | Ranked choice is shown as **rounds** (who was knocked out, where their votes went); the final result first, first choices second. |

## Principles

1. **Ten seconds to a poll.** The first screen is a question and its choices; everything else has a sensible default and
   lives under "Settings". Starters (templates) for the common jobs.
2. **A poll is a form with one question.** "Add a question" turns a poll into a form; there is one builder, one voting
   page, one results page.
3. **Honest about privacy.** Each poll says on the voting page who can see what, in one line. "Anonymous" means no one,
   the poll's owner and IT included, can see who answered what: the server keeps only a keyed hash of the voter, no
   name, and only the day of the answer, not the time (so the audit log can't be matched up against it).
4. **One person, one answer** with sign-in on (by person). With sign-in off: one per browser, and it says so.
5. **Results people want to share.** Every question has several views (bars, columns, donut, word cloud, …), each one
   saved as a PNG for a slide or copied, plus CSV for Excel. A full-screen **present mode** for meetings: big QR code,
   live results.
6. **It expires.** A poll and its answers are deleted a set time after closing (30 days by default, at most 365; admins
   cap it). FileMill stays a tool, not a records system.
7. **Replicable.** "Run it again" copies a poll's questions and settings into a fresh poll; your polls are listed with
   their answers so the weekly one is a click.

## Question types

| Type | Voter sees | Results views | Options |
| --- | --- | --- | --- |
| Single choice | Radio list | Bars, columns, donut, pie | "Other" with text, shuffle, limit per choice |
| Multiple choice | Checkboxes | Bars, columns | Min and max picks, "Other", shuffle, limit per choice |
| Yes / No / Maybe | Three big buttons | Stacked bar, donut | Turn "Maybe" off |
| Date and time slots | A row per slot: Yes, If need be, No | Heat grid, ranked list; the best slot → calendar invite | "If need be" on/off, limit per slot |
| Rating | 1–5 stars or 1–10 | Distribution, average | Scale, end labels |
| Net Promoter Score | 0–10 | NPS gauge, promoters / passives / detractors | Fixed scale |
| Ranking | Drag (or arrow buttons) into order | Points (Borda), ranked-choice rounds | Shuffle |
| Likert grid | Statements × Strongly disagree … Strongly agree | Diverging bars | Statements, 5 or 7 points |
| Number | A number box | Histogram, average and median | Min, max, unit |
| Word cloud | Up to 3 words | Word cloud, top words | Words per person |
| Short or long text | Text box | Answer wall, list | Long or short, max length |

## Settings (per poll)

- **Names:** Show who answered (default) · Anonymous · (sign-in off) Ask for a name, optional.
- **Results:** Everyone, any time · After they answer (default) · After the poll closes · Only me.
- **Answers can be changed** until it closes (default on).
- **Closes:** never (default) · at a date and time · after N answers.
- **Minimum before results show** (anonymous polls; default 3), so a small team's answers can't be worked out.
- **Delete it** N days after it closes (default 30).
- **Intro text** and a **thank-you message**.

## Batches

| Batch | What | Size |
| --- | --- | --- |
| 1 | `app/polls.py` (SQLite `polls.db`, results for every type, ranked-choice rounds, expiry), `/api/polls/*`, the short link `/p/{id}`; the page `web/filemill-polls.js`: your polls, starters, the builder for every type, settings, the voting page, results with a view per type, share link and QR code, CSV, run it again, close, delete. Admin switch. | L |
| 2 | Present mode (live, full screen, QR, next question, hide results), more views and PNG/SVG for each chart, ranked-choice rounds drawn, the best date to a calendar invite, a results summary PDF. | M |
| 3 | Admin: limits (open polls per person, longest keep), polls overview; answering without signing in for guests in a meeting (admin opt-in); Q&A with upvotes. | M |

A check-in after each batch, with a commit and push.
