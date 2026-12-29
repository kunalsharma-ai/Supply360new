# SampTrek Marketplace sample requests

A SampTrek user builds an audience in a project's **Marketplace** tab, gets a price, and launches it as a full, soft or
batch launch. Each launch is a **sample request** (`SR-<project code>-01`). Supply360 reads it, finds the people
through MADP, and invites them. SampTrek has no MADP connection of its own.

## Connection

The SampTrek connection (Integrations, SampTrek) reads sample requests on every sync. Its `pjx_` key needs the
**marketplace:read** permission besides `projects:read`, `sessions:read` and `quotas:read`. Without it the sync still
works and says so in its result (`notes`). A SampTrek without the Marketplace is skipped quietly.

Supply360 must be a vendor of the project in each market at SampTrek, as for any project (entry link, S2S callback).

## Batches

SampTrek sends the whole plan: every wave and its size per market (`plan`). A batch launch keeps the sizes the SampTrek
user typed, so the Sample requests page shows the same batches with the same sizes, each marked Planned, Released
(to apply) or On the project.

## Automatic or Manual, per step

| Step                          | Automatic                                                                                                                                      | Manual                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Matching attributes with MADP | A MADP attribute with the same name and the same answers is used at once (shown as "Matched automatically"). Anything else waits for a person. | A person confirms every match; same-name ones are offered ready to confirm. |
| Applying requests and batches | Each new request and each batch SampTrek releases goes on the project by itself, once everything is matched.                                   | A person presses Apply, and Apply batch N for each new batch.               |
| Sending invitations           | The project's own sending mode: manual, semi-automatic or Autopilot (unchanged).                                                               |                                                                             |

Settings: `PUT /api/v1/sample-requests/settings` `{ matching, apply }` (permission settings.manage). Default Manual.

Matches never use special-category MADP attributes (health and the like), and never an attribute MADP cannot count.
A match is kept per panel attribute (`attribute_matches`), so the next request with the same attribute needs nothing.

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
| GET          | `/api/v1/sample-requests`                        | projects.read                     |
| GET          | `/api/v1/sample-requests/:id`                    | projects.read                     |
| GET          | `/api/v1/sample-requests/attributes`             | audience.read                     |
| PUT / DELETE | `/api/v1/sample-requests/attributes/:panel/:key` | quotas.manage                     |
| POST         | `/api/v1/sample-requests/:id/apply`              | quotas.manage + allocation.manage |
| PUT          | `/api/v1/sample-requests/settings`               | settings.manage                   |

Tests: `apps/api/test/sample-requests.test.ts`, `apps/api/src/marketplace/matching.test.ts`. FIXTURE mode has one
request (`SR-PRX10002-01`, Germany, 5 batches of 40, 80, 60, 70 and 50).
