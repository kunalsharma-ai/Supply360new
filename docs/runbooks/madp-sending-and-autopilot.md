# MADP invitation sending and Autopilot

## How an invitation reaches a member

1. Supply360 holds people through MADP (pseudonymous refs only) and, per batch, asks MADP to authorise them.
2. Supply360 hands each authorised invitation to MADP: `POST /api/v1/supply360/invitations/send` (scope
   `invitations.send`, service signing v1, idempotency key per call). It sends the MADP invitation id, its own
   participation link, `kind` (invitation, reminder, reinvite), `channel` (the policy's "MADP sends invitations by")
   and the survey length and close date, plus the survey name for members and their points (Automation → What
   members see). No personal names, e-mail addresses or phone numbers travel either way.
3. MADP checks consent, opt-outs, minors, bounces, caps and quiet hours again, renders the brand's message and sends it
   through the provider set up in MADP.
4. MADP posts delivery reports back to the connection's **Delivery reports URL** (shown on Integrations → MADP for a
   LIVE connection; it is the callback URL of Supply360's MADP service client), signed with the same client secret.

What Supply360 does with MADP's answer:

| MADP answer                          | Batch                                                         | Person                                             |
| ------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------- |
| queued                               | sent                                                          | `sent`, message id kept on the delivery attempt    |
| refused (consent, opt-out, cap, ...) | carries on                                                    | `delivery_refused`, reason on the delivery attempt |
| `paused`                             | waits (`madp_paused`), goes once MADP sending is on           | stays authorised                                   |
| `sending_off` (panel full or off)    | waits (`madp_limit`), goes as the 24-hour limit frees up      | stays authorised                                   |
| `teen_survey_waiting`                | waits (`madp_teen_approval`), goes after the approval in MADP | stays authorised                                   |
| `panel_update_needed`                | the others go; waits (`madp_panel_update`)                    | stays authorised                                   |
| unreachable, 5xx                     | waits (`madp_unavailable`)                                    | stays authorised                                   |
| 404 (no endpoint) or 403 (no scope)  | blocked (`delivery_unavailable`), a person is told            | stays authorised                                   |

A bounce, complaint, failure or drop cancels that invitation's pending reminders.

## Adults, parents and teens

A quota is for adults, parents or teens (`audience` in its criteria). Each invitation keeps which one it was, MADP is
asked for consent per audience, and results show apart on the project page and on Live. Batches, reminders, follow-ups
and reinvites are the same for all three.

- Parents: only those who said yes to surveys of their own in MADP.
- Teens: 13 to 17 with an active permission. An admin approves each survey in MADP (Teens & surveys) before anything is
  sent, points must be set, and the mail goes to the parent. People are held for 14 days, so approve within that time.
- Device and operating system filters find only people whose device MADP knows.
- A MADP without these answers for adults only. Samp360 DIY notices, picks nobody and asks to update MADP. Deploy MADP
  first.

## Surveys page and points

- With points set, MADP also shows the survey on the member's Surveys page (T2O, MFR, MHO). Without them only the mail
  goes, as before, and the invitations screen says so.
- Each person keeps the points they were offered; a new amount is for new invitations.
- When SampTrek reports the client's decision on a complete (reconciliation, automatic every `RECONCILE_MINUTES`),
  Supply360 hands it to MADP: `POST /api/v1/supply360/rewards`. Approved: the panel adds the points, once. Rejected:
  none. MADP answers with the points it booked.
- What MADP can't take is tried again every 10 minutes. A refusal shows its reason on Reward Event Synchronization;
  **Hand over now** repeats it.
- An approval taken back before it reached MADP is not sent. After the points were booked it raises a quality flag, and
  a person decides.

## Rename, hold or close after sending

Every scheduler pass compares each invited project with what MADP last confirmed and sends the difference:
`POST /api/v1/supply360/projects/state` (`projectRef`, `state`, `name`, `version`; scope `invitations.send`).

| In Supply360                                   | At MADP and on the panels                                     |
| ---------------------------------------------- | ------------------------------------------------------------- |
| New survey name (Automation, What members see) | Open cards get the new name; the mail never holds the name    |
| Pause, or HOLD at SampTrek                     | `hold`: cards go off the Surveys page, waiting mails are kept |
| Resume                                         | `open`: both return, for members whose hold has not ended     |
| Close, or CLOSED / INVOICED at SampTrek        | `closed`, final: cards go, waiting mails are dropped          |

There is no delete: Close takes the survey away from members and keeps the record. Members who finished still get their
points; paused and closed projects with undecided completes of the last 90 days are reconciled every six hours. A MADP
without this route answers 404: nothing else changes, the project page shows the reason, and Supply360 tries again every
10 minutes. Deploy MADP first.

## Autopilot

Per project, off by default, on the Automation page. Turning it on needs `execution.approve` and the project
in **Automatic** mode. It never creates respondents or answers; it only sizes and orders the invitations of real
members inside the execution policy (batch size, daily maximum, quiet hours, kill switch).

- **Waves**: invitations still needed = (cell target − completes − what open invitations should still bring) ÷ the
  cell's completion rate (pulled towards the Delivery forecast assumptions while data is thin), spread over the waves
  left before the field end date (72 hours without one). "Front-loaded" doubles waves in the first half. Never above
  the batch size, people held, the day's room or the wave cap; nothing once the target is reached.
- **Who first**: completes in other projects count double, clicks once, quality fails cost points; people who failed
  quality in at least the set share of their finished surveys (twice or more) are skipped.
- **Reinvites**: dropouts who clicked or started but did not finish, after the set hours, at most 3 times, a day apart,
  never after a final outcome, at most 200 per pass.
- **Behind schedule**: one alert a day when completes are behind the straight line from field start to field end by
  the set percentage.
- **Quality pause**: when at least 20 outcomes came in over the last day and the set share failed quality, was a
  duplicate or security reject, or was flagged as a speeder, Autopilot stops all system waves and reinvites and raises a
  critical alert. Saving Autopilot again resumes it.
- Straightlining needs the answers, which only the survey platform has; Autopilot does not claim to check it.
