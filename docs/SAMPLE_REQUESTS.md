# SampTrek Marketplace sample requests

A SampTrek user builds an audience in a project's **Marketplace** tab, gets a price, and launches it as a full, soft or
batch launch. Each launch is a **sample request** (`SR-<project code>-01`). Supply360 reads it, finds the people
through MADP, and invites them. SampTrek has no MADP connection of its own.

## From arrival to invitations, on the project page

A person needs only the project's own page. Its first card shows four steps and one thing to press at a time:

1. **From SampTrek**: done when the project is here.
2. **Audience**: a sample request whose attributes MADP calls differently is matched here. Otherwise done.
3. **Launch**: puts the waiting sample requests on the project, holds people and goes live. Nobody is invited.
4. **Invitations** (sending plan): how many people to invite, over how many days, and who sends the batches.

The Sample requests page is an overview with the settings below. It is not in the menu; the Projects page
links to it, and Home lists the requests that wait for a person under What to do next. Reminders, separate batches, recontact and reinvite are on the
project page too; `/invitations?project=` leads there, and `/reminders` keeps the list over all projects without a menu entry.

**Sending plan.** Invitations still needed = (completes missing − completes expected from invitations still open) ÷
completes per invitation, spread over the days, one batch a day per quota. The rate is an estimate from SampTrek's
incidence until the project has its own results. _Manual_: a person sends each batch. _Semi-automatic_: Supply360 makes
a batch a day and a person approves it. _Automatic_: Autopilot sends. The limit on people held is raised only when the
person agrees. `GET` and `POST /api/v1/projects/:id/sending-plan`, `POST …/sending-plan/next-batch`.

**Names and codes.** A project is shown by its topic, made from SampTrek's name by fixed rules
(`apps/api/src/ingestion/topic.ts`), and by SampTrek's code with a suffix: PRX10020 is **PRX10020-S360** here. The API
field `projectCode` stays SampTrek's code. The client and SampTrek's project name are kept in the database only, to
find a project by its old name and to refuse a survey name that contains them. They are never sent to the browser.
Members see a survey name made from the topic; for health topics it is the neutral "Share your opinion".

## Connection

The SampTrek connection (Integrations, SampTrek) reads sample requests on every sync. Its `pjx_` key needs the
**marketplace:read** permission besides `projects:read`, `sessions:read` and `quotas:read`. Without it the sync still
works and says so in its result (`notes`). A SampTrek without the Marketplace (no `/sample-requests` endpoint) also
gives a note. Both notes show on the SampTrek Integration card and at the top of the Sample Requests page, together
with how many sample requests the last sync read, so an empty page says why it is empty.

A SampTrek key's scopes cannot be changed. To add marketplace:read, create a new key in SampTrek and paste it with
**Replace key** on the connection card (`PATCH /sources/:id {"apiKey":"pjx_…"}`). Keep the same connection: projects
and sample requests are tied to the connection that imported them, so a second connection would not link its sample
requests to projects the first one imported.

Supply360 must be a vendor of the project in each market at SampTrek, as for any project (entry link, S2S callback).

## Batches

SampTrek sends the whole plan: every wave and its size per market (`plan`). A batch launch keeps the sizes the SampTrek
user typed, so the Sample requests page shows the same batches with the same sizes, each marked Planned, Released
(to apply) or On the project.

## By itself or ask me, per step

| Step                          | By itself                                                                                                                                                                                                         | Manual                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Matching attributes with MADP | A MADP attribute with the same name and the same answers is used at once (shown as "Matched automatically"). Anything else waits for a person.                                                                    | A person confirms every match; same-name ones are offered ready to confirm. |
| Applying requests and batches | Each new request and each batch SampTrek releases goes on the project by itself, once everything is matched.                                                                                                      | A person presses Apply, and Apply batch N for each new batch.               |
| Launching the project         | Once applied, the project holds people in MADP, goes ready and live by itself ("One-click launch", same checks). What still stands in the way (SampTrek not LIVE yet, a missing entry link) shows on the request. | A person presses Launch on the project.                                     |
| Sending invitations           | The project's sending plan: manual, semi-automatic or automatic.                                                                                                                                                  |                                                                             |

Settings: `PUT /api/v1/sample-requests/settings` `{ matching, apply, launch }` (permission settings.manage). `auto` is By itself, `manual` is Ask me. Default `manual`.

Matches never use special-category MADP attributes (health and the like), and never an attribute MADP cannot count.
A match is kept per panel attribute (`attribute_matches`), so the next request with the same attribute needs nothing.

## What comes from SampTrek by itself

- **Live link per country.** Supply360 asks SampTrek's project API with its own vendor code (`?vendor=`), and SampTrek
  answers with Supply360's own entry link for each market (not when the vendor needs unique links or URL protection).
  No pasting, and a link changed at SampTrek replaces the old one.
- **Exact quotas.** Hard quotas set in SampTrek's Marketplace arrive as quota cells (`mk-…`), one per answer, with
  their share of the completes. Applying narrows each cell's MADP audience to that answer's matched values.
- **Nested quotas.** A SampTrek mix such as Male × 18–34 arrives as one `mk-…` cell with a condition per attribute.
  Its audience is the request's audience with every one of those attributes narrowed to the cell's answer (each must
  be matched to a MADP attribute first). The sample request also carries `nested: { keys, cells: [{ values, pct }] }`.
- **Country status.** A country put on hold, paused or closed at SampTrek (by a person, the API or SampTrek's
  auto-pause) arrives at once as the signed `country.status_changed` webhook; sending stops in that country (each send
  checks it) and other countries go on. LIVE again lets sending go on. The poll catches it too if a webhook is lost.
  The whole project on hold at SampTrek puts the project on source hold.
- **Batch timing.** When the next batch goes is set in SampTrek (by hand, every N minutes or hours, or once X% of
  the last batch is complete). Supply360 follows each release; pacing inside a batch (batch size, daily maximum,
  quiet hours, time zone, reminders) stays in the project's Mode and limits: a batch can go in parts (for example 20
  every 5 minutes), and quiet hours can follow each country's own local time instead of one time zone.

## Invited people and follow-up

Invited people, on the project page below the sending plan, lists everyone the survey went to, by country. Each person is shown by a
short **member code** such as `T2O-3FA9-C21B`: the panel and the first 8 hex digits of SHA-256 of the MADP reference.
MADP shows the same code on its Supply360 project page and finds the member by it, so a person here and the member in
MADP can be matched; names and e-mails never leave MADP. Search takes the code (with or without the panel and
dashes) or the full reference. Survey Questions show the same code for the member who asked.

Each row has one status (mail not opened yet / read the mail, survey not opened / opened the survey / finished /
not sent). Until a person opens the survey **Send reminder** mails them again through MADP now (the next automatic
reminder is brought forward, or one more added), one person or everyone not opened in a country. When it can't, the
row says when it can (MADP refuses a second message within a day) or why (link expired, mail bounced).
**Automatic follow-up** sits on top of the list: pick when reminders go by themselves (1, 2, 3, 5 or 7 days after
the survey was sent, up to five; off turns them off). It is the project policy's reminder schedule, and by default
people already invited who have not opened the survey get the new times (their pending reminders are replaced; sent
ones stay). Each row shows when the next automatic reminder goes. Reminders stop by themselves once the person opens
the survey. `PUT /api/v1/projects/:id/invited/auto-reminders` `{ offsetsHours: number[] (24..336), applyToSent }`
(automation.manage, audited `invitations.auto_reminders_set`). Countries show with their flag
(`country-flag-icons`, pictures rather than emoji, which Windows does not draw).

**Results.** Each country card, each panel (T2O, MFR, MHO and any other, always listed) and the six result tiles
count Complete, Screen-out (terminate), Quota full, Drop-out (partial, or opened with no result two hours later), In
the survey and Rejected (quality fail, duplicate, security, technical error), from SampTrek's verified outcomes. A
tile or panel click lists only those people (`result=`, `panel=`). **Remind all N not opened** sends a reminder to
everyone in view who can get one now (`{ all: true, countryCode?, panel? }`); the rest are skipped and counted.

`GET /api/v1/projects/:id/invited?country=&panel=&result=&show=waiting|all&q=<code or ref>`, `POST /api/v1/projects/:id/invited/follow-up`
`{ ids } | { countryCode }` (invitations.dispatch).

## Survey questions from members

A member who has a question about a survey raises a ticket on their panel's Help page. MADP sends it to Supply360
with the delivery reports (`questions` next to `events`), without the member's name, e-mail or phone. Dispatch →
Survey Questions shows it with the project and country. A person notes what the client was told, then answers; MADP
keeps the answer as a draft reply that its support team sends to the member (MADP never sends it by itself).
`GET /api/v1/survey-questions`, `PUT /api/v1/survey-questions/:id/client` `{ clientNote }`,
`POST /api/v1/survey-questions/:id/answer` `{ answer }` (invitations.dispatch). MADP side: kunalsharma-ai/MADP branch
`claude/survey-questions-supply360`.

## Applying

Applying puts on each open quota cell of the request's markets:

- the MADP criteria: the panels, the audience segment as MADP category, one filter per attribute (AND across
  attributes, OR within one). On a SampTrek quota cell a person mapped, the request's filters are added to the cell's own;
- the Supply360 target: completes released so far (sum of released batches), split across the cells;
- a cap on people held: at least the suggested one.

People held under another audience block it (release them on the Quotas page first). When SampTrek stops a request
that was applied, the project is paused. Everything is in the audit log (`sample_request.*`, `marketplace.*`).

## API

| Method       | Path                                             | Permission                        |
| ------------ | ------------------------------------------------ | --------------------------------- |
| GET          | `/api/v1/sample-requests?project=`               | projects.read                     |
| GET          | `/api/v1/sample-requests/:id`                    | projects.read                     |
| GET          | `/api/v1/sample-requests/attributes`             | audience.read                     |
| PUT / DELETE | `/api/v1/sample-requests/attributes/:panel/:key` | quotas.manage                     |
| POST         | `/api/v1/sample-requests/:id/apply`              | quotas.manage + allocation.manage |
| PUT          | `/api/v1/sample-requests/settings`               | settings.manage                   |

Tests: `apps/api/test/sample-requests.test.ts`, `apps/api/src/marketplace/matching.test.ts`. FIXTURE mode has one
request (`SR-PRX10002-01`, Germany, 5 batches of 40, 80, 60, 70 and 50).
