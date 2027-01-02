# SEO report for the website (2 January 2027)

## Done

- **Structure**: 37 pages (home, platform, features, solutions, guides, film, demo, calculator, FAQ, security, about,
  contact, privacy), each with its own main keyword, so that no two compete.
- **On each page**: title, description, canonical address, one `h1`, breadcrumbs, links to related pages, sharing tags
  with a picture of its own, described pictures with their size.
- **Schema** (JSON-LD), only for what is visible on the page: Organization, WebSite, SoftwareApplication, BreadcrumbList,
  Article, VideoObject, FAQPage. No ratings or reviews, because there are none.
- **Technical**: pages made ahead of time, `sitemap.xml` with pictures and the film, `robots.txt`, real 404 answers,
  301 redirects from the app, readable without JavaScript.
- **Managed in the app** (Settings, Website): title, description, keywords, canonical, index or not, sitemap, schema,
  sharing texts and picture, first paragraph, picture texts, redirects, company details, Search Console, Bing, GA4,
  and the SEO check.
- **Consent**: Google's scripts load only after a visitor agrees.

## Measured

Local production build, test browser, not the real server:

- SEO check: 37 pages, 49 links, 0 errors, 0 warnings.
- axe at 360 and 1440 pixels, and overlap check at 360, 820, 1024 and 1440 pixels: nothing found on any page.

| Page     | Phone: largest content | Phone: layout shift | Computer: largest content |
| -------- | ---------------------- | ------------------- | ------------------------- |
| Home     | 1.3 s                  | 0.000               | 0.3 s                     |
| Platform | 0.8 s                  | 0.038               | 0.2 s                     |
| Guides   | 0.8 s                  | 0.021               | 0.2 s                     |

Phone means 1.6 Mbit/s, 150 ms delay and a processor slowed four times. Google calls under 2.5 s and under 0.1 good. On
that phone the home page keeps the processor busy for about half a second in total while the dots start.

## Limits

- Keywords were chosen from what the product does and from how people phrase the questions, **without search volumes**:
  no keyword tool was available.
- No prices, customer stories or reviews are on the site, because none were provided.
- Google stopped showing FAQ results in search; the FAQ schema stays because it does no harm and other readers use it.
- Nobody can promise a ranking. New sites usually need weeks to be read and months to grow.

## What only the owner can do

1. Deploy. The address is that of the app, `samp360.sampledge.com`.
2. Give the legal name, public e-mail and address, and have the privacy page read by a lawyer.
3. Create Search Console, Bing and Analytics accounts, and paste their codes.

## Next

1. After two to four weeks, read the queries in Search Console and adjust titles to what people really type.
2. One new guide a month from questions that come in through the contact form.
3. Real customer stories, with permission.
4. Look at speed in the field (Search Console, Core Web Vitals) once there are enough visitors.
