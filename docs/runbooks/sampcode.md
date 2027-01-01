# SampCode

SampCode is what the original spec calls SampCloud. One SampCode survey is one Supply360 project, on the same project page as SampTrek's.
Supply360 only reads from it.

## Connect it (once)

1. **SampCode, Settings, API keys:** make a key with the Viewer role. The person who makes it needs to see the surveys
   and their analysis.
2. **Supply360, Settings, SampCode, Add connection:** SampCode's address, the key, and the vendor ID
   Supply360 has there (`S360` unless you chose another).
3. **SampCode, Companies:** add Supply360 as a vendor with that vendor ID and the four end links from the Supply360
   page. They are the same for every survey: Supply360 finds the project from the respondent.
4. **SampCode, Settings, Webhooks:** add the webhook address with the four events shown. Paste the secret SampCode
   shows into Supply360. Until then deliveries are refused (401) and only the regular sync brings changes.
5. Add the vendor to each survey Supply360 should fill, then press **Sync now**. Or, since SampCode's
   Settings > Supply360 (its ADR 0096): choose the vendor there and turn on "Send every survey to Supply360 when it
   goes live". SampCode then adds the vendor to each survey at go-live and makes the key and webhook of steps 1
   and 4 on the same page; every survey arrives here the moment it goes live.

## What arrives

- **Only surveys where Supply360 is a vendor.** The sync result says how many were left out. A survey that is sold
  through SampTrek has SampTrek as its vendor, so it arrives from SampTrek only. If a survey has both, the sync warns:
  remove one, or the same people can be invited twice.
- **Code:** `SC-` and the last eight characters of the survey's id, for example `SC-8KQ2M7XA-S360`.
- **Entry link:** read by itself. Supply360 can't use a link that needs a signature or a return address for each
  click; the launch check says so. Turn off signed entry links for that vendor in SampCode.
- **Target:** SampCode's country target. It has no target per vendor, so completes of all vendors count toward it.
- **Quotas:** for surveys in one country. SampCode counts quotas over the whole survey, so with several countries
  Supply360 uses the country targets only.
- **Language, target group, survey length and IR:** from Supply360's offer on the survey in SampCode (SampCode
  fills it in when it adds Supply360 at go-live, Settings > Supply360 there). Without an offer they show as a dash.

## Status

| SampCode            | Supply360                                                        |
| ------------------- | ---------------------------------------------------------------- |
| Draft               | Draft, can't be launched                                         |
| Live                | Live; launch it here. After a hold it comes back as Paused       |
| Paused, or archived | On hold by SampCode, sending stops                               |
| Closed, invoicing   | Closed                                                           |
| Deleted             | On hold: nobody is invited, and it comes back if the survey does |

## Completes and points

Completes come from the signed webhook. Reconciliation reads the newest 500 responses, which is all SampCode's API
returns, so on a larger survey keep the webhook on.

SampCode has no client approval. A complete that its quality review accepts or rejects is decided at once. The others
wait, and so do their points, until the survey is moved to Invoicing.

## When something is wrong

- **Refused webhooks go up:** the secret here is not the one of that webhook. Make a new one in SampCode and paste it.
- **`401` in the sync:** the key was revoked or its maker left. **Replace key** keeps every project.
- **A survey does not arrive:** check that the vendor ID in SampCode is exactly the one on the connection.
