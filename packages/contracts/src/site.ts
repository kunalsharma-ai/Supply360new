import { z } from 'zod';

/**
 * The public website (apps/site). Every page is listed here with the search words it is made for, so the website, its
 * sitemap, the Website page of the app and the SEO check all work from one list. A new page starts here: site.test.ts
 * refuses one without its own title, description and focus.
 */
export const SEARCH_INTENTS = ['brand', 'commercial', 'informational', 'transactional', 'navigational'] as const;
export interface SitePage {
  path: string;
  /** Short name for menus and breadcrumbs. */
  name: string;
  title: string;
  description: string;
  /** The one search this page answers. No two pages share it. */
  focus: string;
  /** Supporting searches: long-tail, questions and related terms. */
  keywords: string[];
  intent: (typeof SEARCH_INTENTS)[number];
  /** The day its words last changed, for the sitemap. */
  changed: string;
  /** Kept out of search by default. */
  noindex?: true;
}
const page = (
  path: string,
  name: string,
  title: string,
  description: string,
  focus: string,
  intent: SitePage['intent'],
  keywords: string[],
  more: Partial<SitePage> = {},
): SitePage => ({ path, name, title, description, focus, intent, keywords, changed: '2027-01-02', ...more });

export const SITE_PAGES: readonly SitePage[] = [
  page(
    '/',
    'Home',
    'Samp360 DIY: The DIY Market Research Fieldwork Platform',
    'Run survey projects yourself. Count who you can reach, launch in one window, and follow each complete until the target is full.',
    'diy market research platform',
    'commercial',
    ['samp360 diy', 'samp360', 'survey sample platform', 'online survey fieldwork', 'market research software'],
  ),
  page(
    '/platform',
    'Features',
    'Features: Market Research Fieldwork Software | Samp360 DIY',
    'One tool for the whole field: projects arrive, people are found, invitations go out, and results come in. See each step on real screens.',
    'market research fieldwork software',
    'commercial',
    [
      'market research software',
      'survey fieldwork software',
      'sample management software',
      'online fieldwork software',
      'market research operations software',
    ],
  ),
  page(
    '/how-it-works',
    'How it works',
    'How It Works: a Research Workflow in Six Steps | Samp360 DIY',
    'From the first sign-in to the final report: how a survey project arrives, finds its people, goes live and reaches its target.',
    'research workflow management',
    'informational',
    [
      'survey project workflow',
      'online survey management',
      'market research process steps',
      'how to run survey fieldwork',
    ],
  ),
  page(
    '/demo',
    'Demo',
    'Survey Platform Demo on Real Screens | Samp360 DIY',
    'Walk one sample project through the real application, from arrival to report. Six stops, demo data, nothing to install or sign up for.',
    'survey platform demo',
    'transactional',
    ['market research software demo', 'samp360 demo', 'sample project walkthrough'],
  ),
  page(
    '/get-started',
    'Get started',
    'Get Started: Sign In or Ask for Access | Samp360 DIY',
    'Three ways in: sign in to your workspace, ask to join the one your company has, or request access for a new team.',
    'samp360 login',
    'transactional',
    ['samp360 sign in', 'samp360 sign up', 'request access survey platform', 'samp360 pricing'],
  ),
  page(
    '/platform/find-survey-respondents',
    'Find people',
    'Find Survey Respondents and Count Them First | Samp360 DIY',
    'Describe who you need by country, audience and attributes, and see how many people can be reached before you promise anything.',
    'find survey respondents',
    'commercial',
    ['survey audience targeting', 'survey feasibility count', 'how to find survey participants', 'panel feasibility'],
  ),
  page(
    '/platform/survey-launch',
    'Launch',
    'Survey Launch: Full, Soft or in Batches | Samp360 DIY',
    'One window to launch a survey: see who can get it, type how many should, set the reward, and choose full launch, soft launch or batches.',
    'survey launch',
    'commercial',
    ['soft launch tool', 'launch a survey to a panel', 'survey batches', 'sample release'],
  ),
  page(
    '/platform/survey-invitations',
    'Invitations',
    'Survey Invitations and Reminders, Automated | Samp360 DIY',
    'Send survey invitations by hand, with approval or fully automatic. Reminders, quiet hours and limits keep members from being over-mailed.',
    'survey invitation software',
    'commercial',
    ['automated survey reminders', 'survey reminder email timing', 'panel invitation management', 'survey quiet hours'],
  ),
  page(
    '/platform/fieldwork-management',
    'Live fieldwork',
    'Fieldwork Management: Quotas, IR and LOI Live | Samp360 DIY',
    'Follow completes, screen-outs, incidence rate and survey length while the field is open, and see early whether a project will make it.',
    'fieldwork management',
    'commercial',
    [
      'survey project management',
      'online research project management',
      'survey quota management',
      'track incidence rate',
      'field progress dashboard',
      'survey delivery forecast',
    ],
  ),
  page(
    '/platform/survey-data-quality',
    'Data quality',
    'Survey Data Quality Checks a Person Decides | Samp360 DIY',
    'Flags show answers that look wrong, such as far too fast. A person decides on each one, and rewards follow only after client approval.',
    'survey data quality',
    'commercial',
    ['speeders in surveys', 'survey quality flags', 'survey reconciliation', 'respondent quality checks'],
  ),
  page(
    '/platform/recontact-surveys',
    'Recontact',
    'Recontact Surveys and Reinvite Drop-Outs | Samp360 DIY',
    'Invite people who took part before into a new study, or send those who left halfway their own link again, with filters by date and outcome.',
    'recontact survey',
    'commercial',
    ['follow-up survey same respondents', 'reinvite survey drop outs', 'longitudinal survey recontact'],
  ),
  page(
    '/platform/survey-reports',
    'Reports',
    'Fieldwork Reports in Excel, CSV and JSON | Samp360 DIY',
    'Fourteen ready reports from invitation funnel to reconciliation. Pick a project and dates, and download the file as Excel, CSV or JSON.',
    'fieldwork report',
    'commercial',
    ['survey field report excel', 'invitation funnel report', 'ir and loi report', 'panel performance report'],
  ),
  page(
    '/platform/ai-copilot',
    'Copilot',
    'AI Copilot for Survey Fieldwork | Samp360 DIY',
    'Ask about your projects in English, Hindi or Hinglish. Copilot reads, explains and proposes. It never sends an invitation by itself.',
    'ai for survey fieldwork',
    'commercial',
    ['market research ai assistant', 'hindi ai assistant research', 'ai fieldwork assistant'],
  ),
  page(
    '/panels',
    'Panels',
    'Online Survey Panels: Consumer, B2B, Health | Samp360 DIY',
    'Turn2Opinion, MyFrequentRewards and MyHealthOpinions in one search. Consumers, professionals, patients, caregivers, parents and teens.',
    'online survey panels',
    'commercial',
    ['turn2opinion', 'myfrequentrewards', 'myhealthopinions', 'consumer survey panel', 'b2b survey panel'],
  ),
  page(
    '/solutions',
    'Solutions',
    'Survey Sample Solutions by Team | Samp360 DIY',
    'How agencies, fieldwork teams, insights teams, healthcare and B2B researchers use one place for survey sample and fieldwork.',
    'survey sample solutions',
    'commercial',
    ['market research sample solutions', 'online sample provider for agencies'],
  ),
  page(
    '/solutions/market-research-agencies',
    'Research agencies',
    'Survey Sample for Market Research Agencies | Samp360 DIY',
    'Answer a feasibility question while the client is on the phone, launch the same day, and keep client names out of every invitation.',
    'sample for market research agencies',
    'commercial',
    ['online sample for agencies', 'quick feasibility for rfq', 'agency fieldwork tool'],
  ),
  page(
    '/solutions/fieldwork-teams',
    'Fieldwork teams',
    'Panel and Fieldwork Team Software | Samp360 DIY',
    'For supply and field managers who run many projects at once: one list, clear next steps, automatic batches and alerts when it slips.',
    'panel management software',
    'commercial',
    ['field manager tools', 'sample supply management', 'multi project fieldwork dashboard'],
  ),
  page(
    '/solutions/insights-teams',
    'Insights teams',
    'DIY Sample for In-House Insights Teams | Samp360 DIY',
    'Run your own survey fieldwork without becoming a field expert. Four clear steps, plain words, and help on every page.',
    'diy market research sample',
    'commercial',
    ['in-house research tools', 'consumer insights sample', 'self-serve survey audience'],
  ),
  page(
    '/solutions/healthcare-research',
    'Healthcare research',
    'Healthcare Survey Sample: Patients and HCPs | Samp360 DIY',
    'Reach patients, caregivers and healthcare professionals through MyHealthOpinions, with health topics kept out of every invitation.',
    'healthcare survey panel',
    'commercial',
    ['patient survey panel', 'hcp survey sample', 'caregiver research participants', 'pharma market research sample'],
  ),
  page(
    '/solutions/b2b-research',
    'B2B research',
    'B2B Survey Respondents and Sample | Samp360 DIY',
    'Find business professionals for a survey, see early how rare they are, and plan enough invitations for a low incidence rate.',
    'b2b survey respondents',
    'commercial',
    ['business professionals survey', 'b2b sample provider', 'decision maker survey', 'low incidence b2b survey'],
  ),
  page(
    '/coverage',
    'Coverage',
    'Multi-Country Survey Fieldwork and Coverage | Samp360 DIY',
    'Run one study in several countries: a count, a quota and a survey link for each, and invitations that wait until morning there.',
    'multi-country survey',
    'commercial',
    ['international survey fieldwork', 'global online sample', 'survey in india and usa', 'survey time zones'],
  ),
  page(
    '/integrations',
    'Integrations',
    'Integrations: SampTrek, SampCode, Slack, Teams | Samp360 DIY',
    'Projects arrive from SampTrek and SampCode, people come from MADP, alerts go to mail, Slack, Google Chat or Teams.',
    'survey sample integrations',
    'navigational',
    ['samptrek', 'sampcode', 'survey webhook', 'server to server survey callback'],
  ),
  page(
    '/data-security',
    'Security',
    'Security and Privacy of Respondent Data | Samp360 DIY',
    'No names, mail addresses or answers are kept here, only member codes. Two-step sign-in for all, eleven roles and a log of every change.',
    'survey respondent data privacy',
    'informational',
    ['research data security', 'panel member privacy', 'two-step sign-in research software'],
  ),
  page(
    '/tools/survey-sample-calculator',
    'Sample calculator',
    'Survey Sample Calculator: Size and Invitations | Samp360 DIY',
    'Free calculator: how many completes you need for your margin of error, and how many people to invite for them at your incidence rate.',
    'survey sample size calculator',
    'informational',
    [
      'how many people to invite to a survey',
      'margin of error calculator',
      'incidence rate calculator',
      'feasibility calculator',
    ],
  ),
  page(
    '/guides',
    'Guides',
    'Survey Fieldwork Guides in Plain Words | Samp360 DIY',
    'Short, practical guides on incidence rate, soft launches, quotas, survey length, invitations and drop-outs, with worked examples.',
    'survey fieldwork guide',
    'informational',
    ['market research fieldwork explained', 'online survey best practices'],
  ),
  page(
    '/guides/incidence-rate',
    'Incidence rate',
    'Incidence Rate in Market Research: Formula and Examples',
    'What incidence rate means, how to calculate it, why it sets the price and time of a study, and what to do when it comes in low.',
    'incidence rate market research',
    'informational',
    [
      'incidence rate formula',
      'what is ir in market research',
      'low incidence survey',
      'how to calculate incidence rate',
    ],
  ),
  page(
    '/guides/soft-launch-survey',
    'Soft launch',
    'Soft Launch of a Survey: How Many and What to Check',
    'Why to send a survey to a few people first, how many is enough, and the seven things to look at before you send it to the rest.',
    'soft launch survey',
    'informational',
    ['what is a soft launch in market research', 'soft launch sample size', 'survey pilot checklist'],
  ),
  page(
    '/guides/survey-quotas',
    'Survey quotas',
    'Survey Quotas Explained, With a Worked Example',
    'How quotas keep a sample balanced, nested against simple quotas, and why a full quota stops people who wanted to answer.',
    'survey quotas',
    'informational',
    ['what are quotas in market research', 'nested quotas', 'quota full meaning', 'quota sampling example'],
  ),
  page(
    '/guides/length-of-interview',
    'Length of interview',
    'Length of Interview (LOI): Measure It and Keep It Short',
    'What LOI means, why the median tells more than the average, and how a long survey costs you completes, quality and goodwill.',
    'length of interview',
    'informational',
    ['loi meaning market research', 'ideal survey length', 'median survey time', 'survey fatigue'],
  ),
  page(
    '/guides/how-many-people-to-invite',
    'How many to invite',
    'How Many People to Invite to a Survey: the Simple Maths',
    'From completes back to invitations in three steps, with a worked example, and why it is better to send in batches than all at once.',
    'how many people to invite to a survey',
    'informational',
    ['survey response rate calculation', 'number of survey invitations needed', 'survey completion rate'],
  ),
  page(
    '/guides/reduce-survey-drop-out',
    'Reduce drop-outs',
    'Reduce Survey Drop-Out: Nine Fixes That Cost Little',
    'Where people leave a survey and why, nine changes that keep them in, and how to win back those who stopped halfway.',
    'reduce survey drop out',
    'informational',
    ['survey abandonment rate', 'why people quit surveys', 'survey dropout rate formula', 'mobile friendly survey'],
  ),
  page(
    '/glossary',
    'Glossary',
    'Market Research Fieldwork Glossary: IR, LOI, CPI and More',
    'The words of survey fieldwork in one line each: incidence rate, LOI, quota full, screen-out, speeder, soft launch, recontact and more.',
    'market research glossary',
    'informational',
    ['fieldwork terms', 'what does quota full mean', 'what is a screen out', 'cpi market research meaning'],
  ),
  page(
    '/faq',
    'Questions',
    'Questions and Answers | Samp360 DIY',
    'What Samp360 DIY does, who it is for, how to get in, what happens to personal data, and who decides before anything is sent.',
    'samp360 diy questions',
    'brand',
    ['samp360 account', 'samp360 help', 'samp360 support'],
  ),
  page(
    '/about',
    'About',
    'About Samp360 DIY: Who We Are and How We Help',
    'We build one place for survey sample and fieldwork, part of the Sampledge family. What we believe in, and how we can support you.',
    'about samp360',
    'brand',
    ['sampledge', 'samp360 company', 'who is samp360'],
  ),
  page(
    '/film',
    'The film',
    'The Samp360 DIY Film: One Minute on Who We Are',
    'Thousands of dots, one story: how the right people find their way to your survey. Watch the one-minute film, with music and captions.',
    'samp360 film',
    'brand',
    ['samp360 video', 'survey platform video'],
  ),
  page(
    '/contact',
    'Contact',
    'Contact Samp360 DIY: Ask for a Walk-Through',
    'Tell us who you want to reach and by when. We answer by mail, and show you the tool on your own kind of project.',
    'contact samp360',
    'transactional',
    ['survey sample quote', 'request survey platform demo'],
  ),
  page(
    '/privacy',
    'Privacy',
    'Privacy on This Website | Samp360 DIY',
    'What this website keeps about you, which is little: what you write in the contact form, and visitor statistics only if you agree.',
    'samp360 privacy',
    'brand',
    [],
  ),
];
export const sitePage = (path: string) => SITE_PAGES.find((p) => p.path === path);

/** Pictures of the website whose description an admin may change. */
export const SITE_IMAGES: Record<string, string> = {
  home: 'Samp360 DIY home screen: two projects wait for a launch, 391 of 2,302 completes so far, in demo data',
  projects: 'Project list in Samp360 DIY with status, countries, completes and the next step of each survey project',
  'find-people': 'Find people screen: choose panels, audience types, countries and filters to count survey respondents',
  launch:
    'Launch window with 609 women and 579 men who can get the survey now, reward points, and full, soft or batch launch',
  'soft-launch': 'A soft launch sent to 100 of 1,000 people, with one button to send the survey to the other 900',
  automation: 'Automation screen with manual, semi-automatic and automatic sending of survey invitations',
  reports: 'Reports screen with fourteen fieldwork reports such as invitation funnel, quotas, IR and LOI',
  'home-dark': 'The home screen of Samp360 DIY in dark mode with a world map made of dots',
  settings: 'Settings screen with connections to SampTrek, SampCode and MADP, people, roles and security',
  'phone-home': 'Samp360 DIY on a phone: the home screen with the two projects that need a decision',
  'phone-projects': 'Samp360 DIY on a phone: the list of survey projects',
};

const Path = z
  .string()
  .trim()
  .regex(/^\/[a-z0-9/_.-]*$/i, 'Start with / and use letters, numbers and dashes')
  .max(200);
const text = (max: number) => z.string().trim().max(max).optional();
const Https = z.url({ protocol: /^https$/, error: 'Use a full https address' }).max(300);

/** What an admin changed for one page. What is left out follows SITE_PAGES. */
export const SitePageSeo = z.object({
  title: text(70),
  description: text(170),
  focus: text(80),
  keywords: z.array(z.string().trim().min(2).max(60)).max(20).optional(),
  /** Another address that is the main one for this text. */
  canonical: z.union([Path, Https]).optional(),
  robots: z.enum(['index', 'noindex']).optional(),
  sitemap: z.boolean().optional(),
  socialTitle: text(90),
  socialDescription: text(200),
  socialImage: z.union([Path, Https]).optional(),
  /** Takes the place of the first paragraph. */
  intro: text(600),
  /** Schema.org data of this page: on unless false. */
  schema: z.boolean().optional(),
});
export type SitePageSeo = z.infer<typeof SitePageSeo>;

export const SiteSettings = z
  .object({
    pages: z.record(Path, SitePageSeo),
    images: z.record(z.string().max(40), z.string().trim().min(5).max(200)),
    /** Old addresses that lead to a page of today (301). */
    redirects: z.array(z.object({ from: Path, to: z.union([Path, Https]) })).max(500),
    company: z.object({
      legalName: text(120),
      email: z.email().max(200).optional(),
      phone: text(30),
      address: text(300),
      /** Profiles such as LinkedIn. */
      profiles: z.array(Https).max(10),
    }),
    tracking: z.object({
      google: z
        .string()
        .regex(/^[\w-]{20,100}$/, 'Paste only the code, not the whole tag')
        .optional(),
      bing: z
        .string()
        .regex(/^[0-9A-F]{32}$/i, 'The code has 32 letters and numbers')
        .optional(),
      ga4: z
        .string()
        .regex(/^G-[A-Z0-9]{6,12}$/, 'It looks like G-AB12CD34EF')
        .optional(),
      gtm: z
        .string()
        .regex(/^GTM-[A-Z0-9]{5,10}$/, 'It looks like GTM-AB12CD3')
        .optional(),
    }),
  })
  .superRefine((s, ctx) => {
    const own = new Set(SITE_PAGES.map((p) => p.path));
    for (const k of Object.keys(s.pages))
      if (!own.has(k))
        ctx.addIssue({ code: 'custom', path: ['pages', k], message: `${k} is not a page of the website` });
    for (const k of Object.keys(s.images))
      if (!(k in SITE_IMAGES)) ctx.addIssue({ code: 'custom', path: ['images', k], message: `${k} is not a picture` });
    const from = new Set<string>();
    s.redirects.forEach((r, i) => {
      const say = (message: string) => ctx.addIssue({ code: 'custom', path: ['redirects', i, 'from'], message });
      if (own.has(r.from)) say(`${r.from} is a page, so nobody could open it any more`);
      if (from.has(r.from)) say(`${r.from} stands here twice`);
      if (s.redirects.some((x) => x.from === r.to))
        say(`${r.to} is redirected again. Lead straight to the last address`);
      from.add(r.from);
    });
  });
export type SiteSettings = z.infer<typeof SiteSettings>;
export const DEFAULT_SITE: SiteSettings = {
  pages: {},
  images: {},
  redirects: [],
  company: { profiles: [] },
  tracking: {},
};

export const ENQUIRY_TOPICS = ['walkthrough', 'sample', 'partnership', 'other'] as const;
export const ENQUIRY_NAMES: Record<(typeof ENQUIRY_TOPICS)[number], string> = {
  walkthrough: 'Show me the tool',
  sample: 'I have a survey and need people',
  partnership: 'Working together',
  other: 'Something else',
};
export const EnquiryCreate = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a full e-mail address').max(254)),
  company: z.string().trim().max(120).default(''),
  topic: z.enum(ENQUIRY_TOPICS),
  message: z.string().trim().min(10, 'Tell a little more, at least 10 characters').max(3000),
  page: Path.default('/contact'),
  /** A field people do not see. Whoever fills it in is a program. */
  website: z.string().max(200).default(''),
});
export type EnquiryCreate = z.infer<typeof EnquiryCreate>;
export const EnquiryStatus = z.object({ status: z.enum(['new', 'answered']) });
export interface Enquiry {
  id: string;
  name: string;
  email: string;
  company: string;
  topic: (typeof ENQUIRY_TOPICS)[number];
  message: string;
  page: string;
  status: 'new' | 'answered';
  createdAt: string;
}

const SITE_PATHS = new Set<string>(['/home', '/robots.txt', '/sitemap.xml', '/icon-192.png', '/icon-512.png']);
/**
 * The website and the app share one address. True for the pages and files of the website; everything else belongs to the
 * app. Whole branches count as the website's, so that old addresses in them can lead on.
 */
export const isSitePath = (path: string) =>
  SITE_PAGES.some((p) => p.path === path) ||
  SITE_PATHS.has(path) ||
  /^\/(platform|solutions|guides|tools|film|media|social|brands|site-assets)\//.test(path);

/** The Website page of the app. `runs` is false for a workspace that does not run the website. */
export interface SiteAdmin {
  runs: boolean;
  address: string;
  settings: SiteSettings;
}

/** What the SEO check found on one address. */
export interface SiteFinding {
  path: string;
  level: 'error' | 'warning';
  text: string;
}
export interface SiteCheck {
  address: string;
  pages: number;
  links: number;
  findings: SiteFinding[];
}

const attr = (tag: string, name: string) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null;
};
const plain = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

/** Reads one page the way a search engine does and says what is wrong with it. */
export function readPage(path: string, html: string) {
  const findings: SiteFinding[] = [];
  const say = (level: SiteFinding['level'], t: string) => findings.push({ path, level, text: t });
  const body = html.replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, '');
  const metas = body.match(/<meta\s[^>]*>/gi) ?? [];
  const meta = (k: string) =>
    attr(metas.find((m) => attr(m, 'name') === k || attr(m, 'property') === k) ?? '', 'content');
  const title = plain(/<title>([\s\S]*?)<\/title>/i.exec(body)?.[1] ?? '');
  const description = plain(meta('description') ?? '');
  const canonical = attr(
    (body.match(/<link\s[^>]*>/gi) ?? []).find((l) => attr(l, 'rel') === 'canonical') ?? '',
    'href',
  );
  const noindex = /noindex/i.test(meta('robots') ?? '');
  if (!title) say('error', 'It has no title');
  else if (title.length > 65) say('warning', `Its title has ${title.length} letters; Google cuts at about 60`);
  if (!description) say('error', 'It has no description');
  else if (description.length < 70 || description.length > 165)
    say('warning', `Its description has ${description.length} letters; 70 to 160 read best`);
  if (!canonical) say('error', 'It names no main address (canonical)');
  for (const k of ['og:title', 'og:description', 'og:image', 'og:url', 'twitter:card'])
    if (!meta(k)) say('warning', `${k} is missing, so a shared link looks bare`);
  if (!/<html[^>]*\slang=/i.test(body)) say('error', 'It does not say its language');
  const heads = [...body.matchAll(/<h([1-6])[\s>]/gi)].map((m) => Number(m[1]));
  const ones = heads.filter((h) => h === 1).length;
  if (ones !== 1) say('error', `It has ${ones} main headings (H1); one is right`);
  heads.forEach(
    (h, i) => i && h > heads[i - 1]! + 1 && say('warning', `A heading jumps from H${heads[i - 1]} to H${h}`),
  );
  const bare = (body.match(/<img\s[^>]*>/gi) ?? []).filter((t) => attr(t, 'alt') === null).length;
  if (bare) say('error', `${bare} pictures have no description`);
  const schema: string[] = [];
  for (const m of body.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    try {
      const d = JSON.parse(m[1]!) as { '@graph'?: { '@type': string }[]; '@type'?: string };
      schema.push(...(d['@graph'] ?? [d as { '@type': string }]).map((x) => x['@type']));
    } catch {
      say('error', 'Its schema data cannot be read');
    }
  const words = plain(body.replace(/<head[\s\S]*?<\/head>|<header[\s\S]*?<\/header>|<footer[\s\S]*?<\/footer>/gi, ''))
    .split(' ')
    .filter(Boolean).length;
  if (words < 200 && !noindex) say('warning', `Only ${words} words, which is thin for search`);
  const links = [
    ...new Set(
      (body.match(/<a\s[^>]*>/gi) ?? [])
        .map((t) => attr(t, 'href') ?? '')
        .filter((h) => h.startsWith('/') && !h.startsWith('//'))
        .map((h) => h.split(/[?#]/)[0]!),
    ),
  ];
  return { title, description, canonical, noindex, schema, words, links, findings };
}

/**
 * The SEO check of the whole website: opens the sitemap, every page in it and every link between them. `get` opens an
 * address of the website; the app, the tests and the command line each bring their own.
 */
export async function checkSite(
  address: string,
  get: (path: string) => Promise<{ status: number; body: string }>,
): Promise<SiteCheck> {
  const findings: SiteFinding[] = [];
  const say = (path: string, level: SiteFinding['level'], t: string) => findings.push({ path, level, text: t });
  const [robots, map] = [await get('/robots.txt'), await get('/sitemap.xml')];
  if (robots.status !== 200) say('/robots.txt', 'error', 'It does not open');
  else {
    if (/^Disallow:\s*\/\s*$/m.test(robots.body))
      say('/robots.txt', 'error', 'It keeps search engines out of everything');
    if (!/^Sitemap:\s*http/m.test(robots.body)) say('/robots.txt', 'warning', 'It does not name the sitemap');
  }
  if (map.status !== 200) say('/sitemap.xml', 'error', 'It does not open');
  const listed = [...map.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
  const todo = [...new Set([...listed, '/'])];
  const seen = new Map<string, ReturnType<typeof readPage>>();
  const links = new Map<string, string>();
  const many = async <T>(all: T[], f: (x: T) => Promise<void>) => {
    const q = [...all];
    await Promise.all(
      Array.from({ length: 6 }, async () => {
        for (let x = q.shift(); x !== undefined; x = q.shift()) await f(x);
      }),
    );
  };
  await many(todo, async (path) => {
    const r = await get(path);
    if (r.status !== 200) {
      say(path, 'error', `It is in the sitemap but answers ${r.status}`);
      return;
    }
    const p = readPage(path, r.body);
    seen.set(path, p);
    findings.push(...p.findings);
    if (p.noindex) say(path, 'error', 'It is in the sitemap but tells search engines to leave it out');
    if (p.canonical && new URL(p.canonical, address).pathname !== path)
      say(path, 'warning', `It is in the sitemap but names ${p.canonical} as the main address`);
    for (const l of p.links) if (!links.has(l)) links.set(l, path);
  });
  await many([...links], async ([l, from]) => {
    if (seen.has(l)) return;
    const r = await get(l);
    if (r.status >= 400) say(from, 'error', `Its link to ${l} leads nowhere (${r.status})`);
    else if (r.status >= 300) say(from, 'warning', `Its link to ${l} takes a detour (${r.status})`);
  });
  for (const k of ['title', 'description'] as const) {
    const by = new Map<string, string[]>();
    for (const [path, p] of seen) if (p[k]) by.set(p[k], [...(by.get(p[k]) ?? []), path]);
    for (const paths of by.values())
      if (paths.length > 1) say(paths[0]!, 'error', `Same ${k} as ${paths.slice(1).join(', ')}`);
  }
  for (const path of seen.keys())
    if (path !== '/' && ![...seen].some(([from, p]) => from !== path && p.links.includes(path)))
      say(path, 'warning', 'No other page links to it');
  findings.sort((a, b) => a.level.localeCompare(b.level) || a.path.localeCompare(b.path));
  return { address, pages: seen.size, links: links.size, findings };
}
