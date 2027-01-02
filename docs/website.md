# The public website

`apps/site` is the website of Samp360 DIY: 37 pages, made ahead of time and refreshed every five minutes from what an
admin set in the app under **Settings, Website**. It shares the logo, the moving dots and the film with the app through
`packages/brand`. It has no sign-in of its own: "Sign in" and "Ask for an account" lead to the app.

## Set it up

| Setting            | Where                  | What                                                                                                                                                                                          |
| ------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WEB_ORIGIN`       | `.env` (already there) | The address of the app, which the website shares. The production stack takes `SITE_URL` and `APP_URL` from it, when it builds and when it runs. Without an address every page says `noindex`. |
| `S360_SITE_TENANT` | `.env` (API)           | The short name of the workspace whose admins manage the website and get the enquiries. Without it, the contact form answers that it is not connected.                                         |

1. Add `S360_SITE_TENANT` to `.env`.
2. Build and start the stack (`deploy/`, with `--env-file .env`). Nothing changes at the edge proxy or in DNS. The `migrate` job adds the table for enquiries (migrations `0044` and `0045`, both only add).
3. In the app, open Settings, Website: fill in Company, then press **Check now** under SEO check.
4. Add the address in Google Search Console and Bing Webmaster Tools, paste their codes under Company and tracking, and
   send them `/sitemap.xml`.

The release workflow reads `SITE_URL` and `APP_URL` from the repository variables of the same name.

## One address with the app

The website and the app are both at `WEB_ORIGIN` (Kunal's decision, 2 January 2027). `deploy/nginx/supply-360.conf`
decides by path who answers:

- `/` is the website for visitors, and Home of the app for a browser with a session cookie. `/home` is always the website.
- The pages and files of the website go to `site`. A new page outside `/platform`, `/solutions`, `/guides` and `/tools`
  needs a line there; `routes.test.ts` fails until it has one, and also when it takes an address from the app.
- Everything else goes to the app or the API as before: sign-in, projects, survey links, webhooks and callbacks.
- While the `site` container is away, the app answers in its place.
- Redirects set in the app work for old addresses below `/platform`, `/solutions`, `/guides` and `/tools`.
- Google Tag Manager is not loaded here, because it can run any code, and on this address that code could act as the
  person who is signed in. Analytics works.

## Every new page follows the same rules

A page does not exist until it is in `SITE_PAGES` (`packages/contracts/src/site.ts`). That entry gives it its address,
title, description, main keyword and supporting keywords, and with it the sitemap, canonical address, sharing tags,
breadcrumbs, schema and its line on the Website page of the app. Then:

- One `h1`, headings in order, and one main keyword that no other page has (a test checks both the keyword and the title).
- Title of 30 to 60 letters, description of 70 to 160.
- Pictures come from `SITE_IMAGES` with a sentence on what they show, and carry their size.
- Link to at least two related pages, and get linked from one.
- Write only what the app does today. No invented numbers, customers, reviews, prices or certificates, and no keyword
  lists in the text.
- Screens are pictures of the DEMO workspace, never of a real one.
- When a page moves, add its old address under Redirects.
- `node scripts/social.mjs` in `apps/site` makes the sharing picture.

CI enforces it: `pnpm --filter @s360/site seo` reads every page and link and fails on an error, and
`pnpm --filter @s360/site e2e` opens every page at four widths, looks for overlaps, and runs axe.

## Privacy

Enquiries hold a name, an address and a message. Only people with `settings.manage` in the workspace of
`S360_SITE_TENANT` can read them, row-level security keeps them from every other workspace, and an admin deletes one
when asked. Nothing is deleted by itself. Google's scripts load only after a visitor agrees.

## The film

`packages/brand/film` holds the film and what makes it (`pnpm --filter @s360/brand film`). The website shows it on the
home page and on `/film`. The app shows it once to each person after signing in; an admin decides under Settings,
Greetings, how often it comes or that it does not, and everybody can switch it off for themselves.
