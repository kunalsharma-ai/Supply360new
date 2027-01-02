# The public website

`apps/site` is the website of Samp360 DIY: 37 pages, made ahead of time and refreshed every five minutes from what an
admin set in the app under **Settings, Website**. It shares the logo, the moving dots and the film with the app through
`packages/brand`. It has no sign-in of its own: "Sign in" and "Ask for an account" lead to the app.

## Set it up

It is part of the web image: `apps/web/start.mjs` starts the app and, beside it, the website, which only the app can
reach. There is no container, port or proxy rule of its own.

- `WEB_ORIGIN` in `.env` (already there) is the address of both. The build takes it, so start the stack with
  `--env-file .env`. Without it every page says `noindex`.
- `S360_SITE_TENANT` in `.env` is the short name of the workspace whose admins manage the website and get the enquiries.
  Without it, the contact form answers that it is not connected.

Then, in the app, open Settings, Website: fill in Company, press **Check now** under SEO check, add the address in Google
Search Console and Bing Webmaster Tools, paste their codes under Company and tracking, and send them `/sitemap.xml`.

## One address with the app

Everybody who opens the address sees the website, signed in or not (Kunal's decision, 2 January 2027). The app begins at
`/login`, `/signup` and `/dashboard`. "Log in" takes a person who is signed in straight to `/dashboard`.

- `apps/web/src/proxy.ts` decides by path. `isSitePath` in `packages/contracts/src/site.ts` knows the pages of
  `SITE_PAGES`, so a new page needs nothing more. `routes.test.ts` fails when a page takes an address from the app.
- Survey links, webhooks and callbacks are as before.
- If the website does not answer, `/` leads to `/login`, and the website is started again.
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
