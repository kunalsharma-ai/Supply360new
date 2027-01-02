// Browser end-to-end check on a running stack (API + web) with the DEMO tenant seeded.
// Usage: E2E_PASSWORD=… [E2E_BASE_URL=http://localhost:3000] [SCREENSHOTS=dir] node e2e/smoke.mjs
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Secret, TOTP } from 'otpauth';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.E2E_PASSWORD;
const SHOTS = process.env.SCREENSHOTS;
if (!PASSWORD) throw new Error('E2E_PASSWORD is required');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

const executablePath = process.env.PW_CHROMIUM_PATH;
const browser = await chromium.launch({ executablePath });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const page = await ctx.newPage();
const consoleErrors = [];
const waiting = new Set();
page.on('request', (r) => waiting.add(r));
for (const e of ['requestfinished', 'requestfailed']) page.on(e, (r) => waiting.delete(r));
page.on('requestfailed', (r) => console.log(`${r.failure()?.errorText} ${r.url()}`));
page.on('crash', () => console.log('The page crashed'));
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
// The console only says "500"; the address tells which call it was.
page.on('response', (r) => r.status() >= 500 && console.log(`${r.status()} ${r.request().method()} ${r.url()}`));

async function axe(label) {
  // Let entrance animations (fade and pop-in) finish, so contrast is measured on what people actually see.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        // Pictures that float on for some seconds change nothing that is measured.
        .filter((a) => a.effect?.getComputedTiming().endTime <= 2500)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  // Audit from the top: scrolled down, the sticky top bar half covers whatever is under it, which axe reports as a
  // target that is too small. Which row that is depends on how many alerts the scheduler has raised by then.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.addScriptTag({ content: AXE });
  const r = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const out = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    return out.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map(
        (v) =>
          `${v.id}(${v.nodes.length}): ${v.nodes
            .slice(0, 3)
            .map((n) => `${n.target.join(' ')} [${(n.failureSummary ?? '').replace(/\s+/g, ' ').trim()}]`)
            .join(' ; ')}`,
      );
  });
  check(`axe: no serious or critical issues on ${label}`, r.length === 0, r.join(', '));
}
const shot = (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
// A step that times out leaves a screenshot and the console errors behind, so the failure can be read.
process.on('uncaughtException', async (e) => {
  console.error(e);
  console.error('Console errors:', consoleErrors.slice(-5));
  console.error('Still waiting for:', [...waiting].map((r) => r.url()).slice(0, 10));
  const text = page.evaluate(() => document.body.innerText.slice(0, 1500));
  console.error(
    'On the page:',
    await Promise.race([text, new Promise((r) => setTimeout(r, 5000, 'no answer'))]).catch((x) => x.message),
  );
  await page.screenshot({ path: `${SHOTS ?? '.'}/failure.png` }).catch(() => {});
  process.exit(1);
});

// 1. Unauthenticated visit goes to sign-in
const cspViolations = [];
page.on('console', (m) => /Content Security Policy/i.test(m.text()) && cspViolations.push(m.text()));
await page.goto(`${BASE}/users`);
await page.waitForURL(/\/login/);
check('signed-out visit redirects to /login with next', page.url().includes('next=%2Fusers'));
const csp = (await page.request.get(`${BASE}/login`)).headers()['content-security-policy'] ?? '';
check(
  'pages carry a nonce-based Content-Security-Policy',
  /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/.test(csp) && csp.includes("frame-ancestors 'none'"),
);
await axe('sign-in');
await shot('01-login');
await page.click('button[type=submit]');
check('empty fields are named', (await page.getByText(/^Enter your (workspace|e-mail|password)$/).count()) === 3);
const mood = () => page.locator('.auth-card').getAttribute('data-mood');

// 2. Wrong password is refused with a message
await page.fill('#tenant', 'demo');
await page.fill('#email', 'tenant_admin@demo.example.invalid');
await page.fill('#password', 'wrong-password-000');
await page.click('button[type=submit]');
await page.getByText('Workspace, e-mail or password is wrong').waitFor();
check(
  'wrong password turns the card red and does not say which part was wrong',
  (await mood()) === 'bad' && (await page.locator('input[aria-invalid=true]').count()) === 3,
);
await axe('sign-in refused');
await shot('01b-login-refused');

// 3. Correct password → MFA enrol (first time) or challenge
await page.fill('#password', PASSWORD);
await page.click('button[type=submit]');
await page.waitForSelector('#code');
check('the right password turns the card green', (await mood()) === 'good');
const secretText = await page
  .locator('code.font-mono')
  .first()
  .textContent()
  .catch(() => null);
const secret = secretText?.trim() || process.env.E2E_TOTP_SECRET;
if (!secret) throw new Error('Account already enrolled: set E2E_TOTP_SECRET');
console.log(`TOTP secret for this run: ${secret.slice(0, 4)}…`);
await shot('02-mfa-setup');
await page.fill('#code', new TOTP({ secret: Secret.fromBase32(secret), period: 30, digits: 6 }).generate());
await page.click('button[type=submit]');
await page.waitForURL(`${BASE}/users`);
check('MFA completes and returns to the page asked for', page.url().endsWith('/users'));
const greeting = page.getByTestId('greeting');
await greeting.waitFor();
check(
  'the film welcomes a first sign-in by name',
  (await greeting.getAttribute('data-kind')) === 'story' && /DEMO/i.test(await greeting.innerText()),
);
const filmed = await page
  .waitForFunction(() => document.querySelector('video')?.currentTime > 0.5, null, { timeout: 15000 })
  .then(
    () => page.locator('video').evaluate((v) => v.muted),
    () => null,
  );
check('it plays by itself, without sound', filmed === true);
await page.getByRole('button', { name: 'Pause' }).click();
check('it can be paused', await page.locator('video').evaluate((v) => v.paused));
await axe('the film');
check(
  'the page behind the greeting is already loaded',
  (await page.locator('tbody tr').first().waitFor({ state: 'attached' }), true),
);
await shot('02b-welcome');
await page.getByRole('button', { name: 'Go to my work' }).click();
await greeting.waitFor({ state: 'detached' });
check('one press ends the film', true);
await page.getByRole('heading', { name: 'People and roles' }).waitFor();
await page.locator('tbody tr').first().waitFor();
check('users page lists the DEMO accounts', (await page.locator('tbody tr').count()) >= 11);
await axe('users');
await shot('04-users');

// 4. Command centre, honest empty states
await page.goto(`${BASE}/dashboard`);
const home = page.getByRole('main');
await home.getByRole('heading', { name: 'Connections' }).waitFor();
const attention = page.getByRole('region', { name: /What to do next/ });
await attention.getByText('PRX10001-S360').waitFor();
check('home says what to do next', (await attention.getByText('not launched here yet').count()) >= 1);
check(
  'the first thing to do is one press away',
  (
    await home
      .getByRole('link', { name: /^Launch / })
      .first()
      .getAttribute('href')
  ).startsWith('/projects/'),
);
await page.getByRole('region', { name: 'Latest updates' }).getByText('New project from SampTrek').first().waitFor();
const guide = page.getByTestId('setup-guide');
check(
  'the setup guide does not count demo data as set up',
  (await guide.getByText('Demo data only').count()) === 2 && (await guide.getByText('1 of 4 done').isVisible()),
);
check(
  'Samp360 Royal is the default theme',
  (await page.evaluate(() => document.documentElement.dataset.theme)) === 'royal',
);
await page.getByRole('button', { name: 'Help and support' }).click();
await page.getByRole('menuitem', { name: 'How it works' }).click();
await page.getByRole('dialog').waitFor();
check(
  'the four steps are explained on every page',
  (await page.getByRole('dialog').getByRole('listitem').count()) === 4,
);
await axe('how it works');
await shot('03b-how-it-works');
await page.keyboard.press('Escape');
await page.getByRole('dialog').waitFor({ state: 'detached' });
await axe('home');
await shot('03-command-centre');

// 5. Command palette with keyboard
await page.keyboard.press('Control+k');
await page.getByPlaceholder('Where do you want to go?').fill('audit');
await page.keyboard.press('Enter');
await page.waitForURL(`${BASE}/audit`);
check('⌘K palette navigates by keyboard', page.url().endsWith('/audit'));
await page.locator('tbody tr').first().waitFor();
check('audit log shows the sign-in entries', (await page.getByText('auth.mfa_enrolled').count()) > 0);
await axe('audit');
await shot('05-audit');

// 6. Create a person through the dialog
await page.goto(`${BASE}/users`);
await page.getByRole('button', { name: 'Add person' }).click();
const stamp = Date.now();
await page.fill('#n-name', 'DEMO New Analyst');
await page.fill('#n-email', `analyst-${stamp}@demo.example.invalid`);
await page.fill('#n-pass', 'demo-analyst-password-1');
await page.getByRole('checkbox', { name: 'Quality Analyst' }).check();
await page.getByRole('dialog').getByRole('button', { name: 'Add person' }).click();
await page.getByText(`analyst-${stamp}@demo.example.invalid`).waitFor();
check('a new person can be added from the UI', true);

// 7. Settings, security, planned module, roles tab
await page.goto(`${BASE}/settings`);
await page.getByLabel('Display name').waitFor();
const menuItems = page.getByRole('complementary', { name: 'Main navigation' }).getByTestId('menu-entry');
check('the menu has seven entries', (await menuItems.count()) === 7, (await menuItems.allInnerTexts()).join(', '));
check(
  'Settings leads to every setup page, SampCode included',
  (await page.getByRole('main').getByRole('listitem').getByRole('link').count()) === 12 &&
    (await page
      .getByRole('main')
      .getByRole('link', { name: /SampCode/ })
      .isVisible()),
);
await page.getByRole('switch', { name: 'Motion effects' }).click();
check(
  'motion toggle turns effects off',
  (await page.evaluate(() => document.documentElement.dataset.motion)) === 'off',
);
await page.getByRole('switch', { name: 'Motion effects' }).click();
await axe('settings');
await shot('06-settings');
/** Nothing sticks out of the page, and no two cells or tiles in a row lie on top of each other. */
const collisions = () =>
  page.evaluate(() => {
    const out = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) out.push(`page is ${root.scrollWidth - root.clientWidth}px too wide`);
    for (const el of document.querySelectorAll('main td, main th, main section, main button, main dl, main h1')) {
      if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth && getComputedStyle(el).display !== 'inline')
        out.push(`${el.tagName} "${el.textContent.slice(0, 30)}" is cut or spills`);
    }
    return out;
  });
const fitsEverywhere = async (what) => {
  const size = page.viewportSize();
  const bad = [];
  for (const width of [360, 768, 1024, 1280, 1536, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    bad.push(...(await collisions()).map((x) => `${width}: ${x}`));
  }
  await page.setViewportSize(size);
  if (bad.length) console.log(bad.join('\n'));
  check(`${what} fits every screen width with no overlap`, bad.length === 0);
};
// Greetings: every kind can be shown, each with its own scene, and none breaks a page or a rule.
await page.goto(`${BASE}/settings/greetings`);
const shows = page.getByRole('button', { name: /^Show an example/ });
await shows.first().waitFor();
await axe('greetings');
await fitsEverywhere('greetings');
const scenes = new Set();
for (let i = 0; i < (await shows.count()); i++) {
  await shows.nth(i).click();
  await greeting.waitFor();
  scenes.add(await greeting.getAttribute('data-scene'));
  if (i < 9) await axe(`greeting ${await greeting.getAttribute('data-kind')}`);
  if (i === 0) await fitsEverywhere('the film');
  const close = page.getByRole('button', { name: /^(Go to my work|Close the greeting)$/ });
  await close.click();
  await greeting.waitFor({ state: 'detached' });
}
check('fourteen kinds of greetings use eight scenes', (await shows.count()) === 14 && scenes.size === 8);
await page.getByRole('link', { name: 'Messages', exact: true }).click();
await page.getByRole('button', { name: 'New message' }).click();
const words = page.getByRole('dialog', { name: 'New message' });
await words.getByLabel('Kind').selectOption('occasion');
await words.getByRole('textbox', { name: /^Message/ }).fill('Happy Diwali, {name}');
await words.getByRole('button', { name: 'Save' }).click();
check('a special day without its dates is refused', await words.getByText('A special day needs its dates').isVisible());
await axe('new greeting');
const thisDay = new Date().toLocaleDateString('en-CA');
await words.getByLabel(/^First day/).fill(thisDay);
await words.getByLabel(/^Last day/).fill(thisDay);
await words.getByRole('button', { name: 'Save' }).click();
await words.waitFor({ state: 'detached' });
await page.getByLabel('Search messages').fill('Diwali');
await page.getByTestId('greeting-message').getByText('Happy Diwali, {name}').waitFor();
await page.getByRole('button', { name: 'Archive: Happy Diwali, {name}' }).click();
await page.getByText('Nothing matches').waitFor();
check('a greeting is written, found and archived', true);
await axe('greeting messages');
await page.getByRole('link', { name: 'When and how' }).click();
await page.getByTestId('rule-daily').waitFor();
await axe('greeting rules');
await fitsEverywhere('greeting rules');
await shot('06b-greetings');
await page.goto(`${BASE}/settings/website`);
if (
  await page
    .getByTestId('site-page')
    .first()
    .waitFor({ timeout: 8000 })
    .then(
      () => true,
      () => false,
    )
) {
  await axe('website pages');
  await fitsEverywhere('website pages');
  await page.getByLabel('Search pages and keywords').fill('/about');
  await page
    .getByRole('button', { name: /^Change: / })
    .first()
    .click();
  const seo = page.getByRole('dialog');
  await seo.getByRole('textbox', { name: /^Title in search/ }).fill('About the team');
  check(
    'the search result is shown while typing',
    (await seo.getByTestId('snippet').innerText()).includes('About the team'),
  );
  await axe('website page texts');
  await shot('06c-website');
  await seo.getByRole('button', { name: 'Save' }).click();
  await seo.waitFor({ state: 'detached' });
  await page.getByText('Changed here').waitFor();
  const told = await page.evaluate(async () => (await (await fetch('/api/v1/site')).json()).pages['/about']?.title);
  check('a new title reaches the website', told === 'About the team');
  await page
    .getByRole('button', { name: /^Change: / })
    .first()
    .click();
  await seo.getByRole('button', { name: 'Back to the built-in text' }).click();
  await seo.waitFor({ state: 'detached' });
  for (const tab of ['Pictures', 'Redirects', 'Company and tracking', 'SEO check', 'Enquiries']) {
    await page.getByRole('link', { name: tab, exact: true }).click();
    await page.waitForTimeout(600);
    await axe(`website: ${tab}`);
    await fitsEverywhere(`website: ${tab}`);
    await shot(`06d-website-${tab.split(' ')[0].toLowerCase()}`);
  }
} else check('the website page opens', false, 'the API needs S360_SITE_TENANT=demo');
await page.goto(`${BASE}/security`);
await page.getByRole('heading', { name: 'What protects this workspace' }).waitFor();
await axe('security');
await shot('07-security');

// 7b. Phase 2: projects from SampTrek (FIXTURE), lifecycle, signed webhooks, redirects
await page.goto(`${BASE}/projects`);
const rows = page.getByTestId('project-row');
await rows.first().waitFor();
const allProjects = await rows.count();
check('the centre lists every imported project on one page', allProjects >= 3);
check(
  'projects go by topic and by the SampTrek code with a suffix',
  await rows.filter({ hasText: 'PRX10001-S360' }).getByRole('link', { name: 'Grocery shopping' }).isVisible(),
);
/** Neither the client nor SampTrek's own project name is on the screen. */
const noClient = async (where) =>
  check(
    `no client name on the ${where}`,
    !/FIXTURE Client|shopper tracker|Medicine counselling/.test(await page.locator('body').innerText()),
  );
await noClient('centre');
await fitsEverywhere('project centre');
await axe('project centre');
await shot('11-projects');
const holdTab = page.getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: /On hold/ });
const held = Number((await holdTab.innerText()).match(/\d+/)[0]);
await holdTab.click();
await page.waitForFunction((n) => document.querySelectorAll('[data-testid=project-row]').length === n, held);
check(
  'a status shows its count and filters to exactly those projects',
  held > 0 && held < allProjects && page.url().includes('state=hold'),
);

/** Finds a project by the code people see. */
const openProject = async (code) => {
  await page.goto(`${BASE}/projects`);
  await page.getByLabel('Search topic or project code').fill(code);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=project-row]').length === 1);
  await rows.getByRole('link').click();
  await page.getByTestId('flow').waitFor();
};
await openProject('PRX10001-S360');
const brief = page.getByTestId('brief');
check(
  'the project page opens with what is needed',
  (await brief.getByText('Adults 18+, main grocery shopper').isVisible()) &&
    (await brief.getByText('United States').isVisible()),
);
await noClient('project page');
check(
  'there is no approval step: Launch is the one thing to press',
  (await page.getByRole('button', { name: /Mark ready|Approve/ }).count()) === 0 &&
    (await page.getByRole('button', { name: 'Launch', exact: true }).isEnabled()),
);
await fitsEverywhere('project page');
const projectUrl = page.url();

// 7c. Phase 3: audience from MADP (FIXTURE), quota mapping, allocation and reservations
await page.goto(`${BASE}/audience/finder`);
await page.getByRole('button', { name: 'Count people' }).click();
await page.getByTestId('unique-people').waitFor();
const unique = Number((await page.getByTestId('unique-people').innerText()).replaceAll(',', ''));
check('Audience Finder counts the DEMO population once per person', unique === 6000, `got ${unique}`);
check('people in several panels are explained, not added up', await page.getByText('in more than one').isVisible());
await axe('audience finder');
await shot('17-audience-finder');

const builderHeight = () =>
  page.evaluate(() => document.querySelector('main fieldset').parentElement.getBoundingClientRect().height);
await page.getByRole('button', { name: 'Add a country' }).click();
await page.getByLabel('Search countries').fill('united s');
await page.getByRole('button', { name: 'United States', exact: true }).click();
await page.getByRole('button', { name: 'Done' }).click();
const before = await builderHeight();
await page.getByRole('button', { name: 'Add a filter' }).click();
check(
  'the filter never offers special-category attributes',
  !(await page.getByTestId('attribute-picker').innerText()).includes('Ethnicity'),
);
await axe('list of filters');
await page.getByLabel('Search attributes').fill('gend');
await page.getByRole('button', { name: 'Gender (self-reported)' }).click();
check(
  'a new filter picks no value by itself',
  await page.getByRole('button', { name: 'Add filter', exact: true }).isDisabled(),
);
await page.getByRole('button', { name: 'female', exact: true }).click();
await axe('choices of a filter');
await shot('18a-filter-choices');
await page.getByRole('button', { name: 'Add filter', exact: true }).click();
await page.getByRole('button', { name: 'Add a filter' }).click();
await page.getByRole('button', { name: 'Urbanicity' }).click();
await page.getByRole('button', { name: 'urban', exact: true }).click();
await page.getByRole('button', { name: 'Add filter', exact: true }).click();
check('chosen filters sit side by side', (await page.getByTestId('filter-pill').count()) === 2);
check('adding filters does not stretch the form', Math.abs((await builderHeight()) - before) < 4);
await page.getByRole('button', { name: 'Count people' }).click();
await page.waitForFunction(() => {
  const n = document.querySelector('[data-testid="unique-people"]')?.textContent;
  return n && n !== '6,000';
});
await page.getByRole('button', { name: 'Save for later' }).click();
await page.fill('#seg-name', 'E2E women');
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText('Saved “E2E women”').waitFor();
await page.getByRole('button', { name: 'E2E women' }).waitFor();
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('audience finder with filters');
await shot('18-audience-filter');

await page.goto(projectUrl);
await page.goto(`${projectUrl}/audience`);
await page.getByText('US · Female', { exact: true }).waitFor();
await page.getByText('Suggested').first().waitFor();
await axe('quota suggestions');
await shot('20a-quota-suggestions');
for (const cell of ['GB · whole market', 'US · Female', 'US · Male']) {
  await page
    .getByRole('row', { name: new RegExp(cell) })
    .getByRole('button', { name: 'Choose' })
    .click();
  const dlg = page.getByRole('dialog');
  await dlg.getByText('Already selected for you').waitFor();
  const on = async (name) =>
    (await dlg.getByRole('button', { name, exact: true }).getAttribute('aria-pressed')) === 'true';
  const gender = cell.split(' · ')[1].toLowerCase();
  check(
    `${cell}: the audience SampTrek describes is already selected`,
    (await on('Consumer')) &&
      (cell.startsWith('GB') ||
        (await dlg.getByRole('button', { name: `Gender (self-reported): ${gender}`, exact: true }).isVisible())),
  );
  // The rest of this run sends on Turn2Opinion only.
  for (const p of ['MFR', 'MHO']) if (await on(p)) await dlg.getByRole('button', { name: p, exact: true }).click();
  await dlg.getByRole('button', { name: 'Count people' }).click();
  await dlg.getByTestId('unique-people').waitFor();
  if (cell === 'US · Female') {
    await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
    await axe('choose an audience');
    await shot('20b-choose-audience');
  }
  await dlg.getByRole('button', { name: 'Save audience' }).click();
  await dlg.waitFor({ state: 'hidden' });
}
check(
  'every quota has an audience',
  // The dialog closes before the refreshed quotas arrive.
  await page
    .getByText('Not chosen yet')
    .first()
    .waitFor({ state: 'detached', timeout: 15000 })
    .then(
      () => true,
      () => false,
    ),
);

await page.getByText('Change the completes of each quota').click();
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText('Completes saved').waitFor();
// Stacked toasts fade out behind the newest one; let them go before checking contrast.
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('completes per quota');
await shot('19-allocation');
check(
  'nobody has to hold, release or limit people by hand',
  (await page
    .getByRole('main')
    .getByText(/\b(held|hold people|release|limit)\b/i)
    .count()) === 0,
);
await fitsEverywhere('audience and quotas of a project');
await axe('quota management');
await shot('20-quotas');

await page.goto(`${BASE}/audience/segments`);
await page.getByRole('link', { name: 'Open E2E women' }).waitFor();
await axe('segments');
await shot('21-segments');
const segmentLink = await page.getByRole('link', { name: 'Open E2E women' }).getAttribute('href');
await page.goto(`${BASE}${segmentLink.replace('/finder', '/filter')}`);
await page.getByTestId('unique-people').waitFor();
check(
  'an old Dynamic Audience Filter link opens the saved audience in the Audience Finder',
  page.url().includes('/audience/finder?segment=') && (await page.getByTestId('filter-pill').count()) === 2,
);

await page.goto(`${BASE}/integrations/madp`);
await page.getByRole('button', { name: 'Check' }).click();
await page.getByText('MADP answered').waitFor();
await axe('MADP integration');
await shot('22-madp');

await page.goto(projectUrl);
await page.getByTestId('flow').waitFor();
await page.getByRole('button', { name: 'Launch', exact: true }).click();
const sendCells = page.getByTestId('send-cell');
await sendCells.first().waitFor();
const later = page.getByRole('button', { name: 'Launch only, send later' });
check('Launch waits for the link SampTrek did not send', await later.isDisabled());
const noLink = page.getByRole('checkbox', { name: /Launch without a missing link/ });
await noLink.check();
check('a missing link can be ignored', await later.isEnabled());
await noLink.uncheck();
for (const cc of ['GB', 'US']) await page.fill(`#link-${cc}`, `https://samptrek.example/s/FX${cc}?uid=[UID]`);
await page.getByTestId('reach').nth(2).waitFor();
await page.fill('#send-all', '300');
const typed = await sendCells
  .getByLabel('How many should get it')
  .evaluateAll((xs) => xs.reduce((a, x) => a + Number(x.value), 0));
check('one number is shared over the quotas', typed === 300, `got ${typed}`);
await axe('launch dialog');
await shot('12a-launch-dialog');
await later.click();
await page.getByRole('heading', { name: 'Send the survey' }).waitFor();
check(
  'links pasted and launched in one step',
  await page.getByRole('main').getByText('Live', { exact: true }).first().isVisible(),
);
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('project detail');
await shot('12-project-detail');

// A client project that arrived with its link and its audience: one press, nothing to fill in
await openProject('PRX10005-S360');
await page.getByText('Ready to launch', { exact: true }).waitFor();
await axe('project ready to launch');
await shot('12b-pharmacist-project');
await page.getByRole('button', { name: 'Launch', exact: true }).click();
const pharm = page.getByTestId('send-cell');
await pharm.getByTestId('reach').waitFor();
check(
  'a Pharmacist project selects healthcare professionals by itself',
  await pharm.getByText('MHO · Healthcare professional').isVisible(),
);
check(
  'the survey name hides the health topic, and points are never made up',
  (await page.inputValue('#send-title')) === 'Share your opinion' && (await page.inputValue('#send-points')) === '',
);
const goSend = page.getByRole('button', { name: /^Launch and send/ });
await pharm.getByRole('button', { name: 'All', exact: true }).click();
check('it does not send before the points are typed', await goSend.isDisabled());
await page.fill('#send-points', '200');
await page.getByText('Soft launch', { exact: true }).click();
await page.fill('#send-first', '3');
// So that the result does not depend on the time of day of this run.
const night = page.getByRole('checkbox', { name: /Send now, even at night/ });
if (await night.count()) await night.check();
await axe('launch and send');
await shot('12c-pharmacist-launch');
await goSend.click();
const panel = page.getByTestId('send-panel');
await panel.getByText(/^Soft launch: 3 of \d+ sent$/).waitFor();
check('one press launches the project and sends the soft launch', true);
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await fitsEverywhere('soft launch under way');
await axe('soft launch under way');
await shot('12d-soft-launch');
await panel.getByRole('button', { name: /^Send to the other \d+ now$/ }).click();
await panel.getByTestId('send-now').waitFor({ state: 'detached' });
check('a second press sends it to the rest', await panel.getByText('Send to more people').isVisible());
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await shot('12e-all-sent');

// 7d. Phase 4: execution policy, a batch through MADP (FIXTURE delivery), router, reminders, schedule, kill switch
const pid = projectUrl.split('/').pop();
await page.goto(`${BASE}/automation?project=${pid}`);
await page.getByRole('heading', { name: 'How invitations go out' }).waitFor();
check('no limit is filled in until a person sets it', (await page.inputValue('#p-batch')) === '');
for (const [sel, v] of [
  ['#p-batch', '10'],
  ['#p-daily', '1000'],
  ['#p-review', '15'],
  ['#p-esc', '50'],
  ['#p-qs', '0'],
  ['#p-qe', '0'],
  ['#p-link', '7'],
  ['#p-rem', '24, 72'],
  ['#p-speed', '40'],
  ['#p-title', 'Your morning coffee'],
  ['#p-points', '150'],
  ['#p-reason', 'E2E policy'],
])
  await page.fill(sel, v);
await page.selectOption('#p-tz', 'UTC');
await page.getByRole('checkbox', { name: 'Turn2Opinion' }).check();
await page.getByRole('button', { name: 'Save', exact: true }).click();
await page.getByText('Policy saved as version 1').waitFor();
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('workflow automation');
await shot('23-automation');

await page.goto(`${BASE}/invitations?project=${pid}`);
await page.waitForURL(projectUrl);
check('an old invitations link opens the project page', true);
await page.getByRole('button', { name: 'Send the survey', exact: true }).click();
await page.getByTestId('reach').first().waitFor();
await page.getByLabel('How many should get it').first().fill('5');
check('name and points saved before are filled in', (await page.inputValue('#send-points')) === '150');
await page.getByRole('button', { name: 'Send to 5 people' }).click();
await page.getByText('Sent to 5 people').waitFor();
await page.getByTestId('send-panel').waitFor();
const invitedPeople = page.getByRole('heading', { name: 'Invited people' });
await invitedPeople.waitFor();
check(
  'invited people and reminders are on the project page',
  await page.getByRole('button', { name: /^Remind all/ }).isVisible(),
);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await fitsEverywhere('project page with invited people');
await axe('project page with invited people');
await shot('24-invitations');
await invitedPeople.scrollIntoViewIfNeeded();
await shot('24b-invited-people');
check(
  'invitations and reminders have no menu entry of their own',
  (await page
    .getByRole('complementary')
    .getByText(/Invitation Engine|Reminder Engine/)
    .count()) === 0,
);

const visitor = await ctx.newPage();
await visitor.goto(`${BASE}/api/v1/i/demo/${'x'.repeat(44)}`);
check(
  'a forged participation link lands on a plain page and reveals nothing',
  await visitor.getByRole('heading', { name: 'This link does not work' }).isVisible(),
);
await visitor.close();
await page.goto(`${BASE}/router`);
await page.getByRole('cell', { name: 'Invalid', exact: true }).first().waitFor();
await axe('survey router');
await shot('25-router');

await page.goto(`${BASE}/reminders`);
await page.getByRole('cell', { name: 'Pending', exact: true }).first().waitFor();
check(
  'reminders are planned for the invited who have not clicked',
  (await page.getByRole('cell', { name: 'Pending', exact: true }).count()) > 0,
);
await axe('reminder engine');
await shot('26-reminders');

await page.goto(`${BASE}/schedule`);
await page.getByText('Project calendars').waitFor();
await page.locator('tbody tr').first().waitFor();
await axe('scheduling engine');
await shot('27-schedule');

await page.goto(`${BASE}/automation?project=${pid}`);
await page.getByRole('button', { name: 'Emergency stop' }).click();
await page.fill('#stop-reason', 'E2E drill');
await page.getByRole('button', { name: 'Stop all sending' }).click();
await page.getByText('Emergency stop is on for every project').waitFor();
check('the emergency stop shows on every screen that sends', true);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await shot('28-kill-switch');
await page.getByRole('button', { name: 'Lift emergency stop' }).click();
await page.fill('#stop-reason', 'E2E drill over');
await page.getByRole('button', { name: 'Lift the stop' }).click();
await page.getByText('Sending resumed').waitFor();

// 7e. Phase 5: outcomes from SampTrek's signed S2S callbacks, live fieldwork, IR, LOI, quality, reconciliation,
// rewards, recontact and reinvite
await page.goto(`${BASE}/participation?project=${pid}`);
await page.waitForURL(`${BASE}/projects/${pid}/results`, { timeout: 15000 }).catch(() => {});
check('an old Participation link opens the results of the project', page.url().endsWith(`/projects/${pid}/results`));
await page.getByText('Every event', { exact: true }).click();
await page.getByText('Play a respondent').waitFor();
for (const [status, loi] of [
  ['complete', '12'],
  ['complete', '2'],
  ['terminate', '4'],
]) {
  await page.selectOption('#sim-status', status);
  await page.fill('#sim-loi', loi);
  await page.getByRole('button', { name: 'Send callback' }).click();
  await page
    .getByText(/^SampTrek callback recorded/)
    .first()
    .waitFor();
  await page.mouse.move(5, 5); // a hovered toast never times out
  await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
}
await page.getByRole('cell', { name: 'SampTrek S2S' }).first().waitFor();
check(
  'signed S2S callbacks appear as participation events',
  (await page.getByRole('cell', { name: 'SampTrek S2S' }).count()) >= 3,
);
await axe('participation tracker');
await shot('29-participation');

await page.getByRole('link', { name: 'Quality and rewards' }).click();
await page.getByRole('button', { name: 'Reconcile now' }).click();
await page.getByText(/^Reconciled \d+ sessions/).waitFor();
await page.getByText('Sessions at the source').waitFor();
await page.getByRole('button', { name: /Play client: approve 5/ }).click();
await page.getByText(/^Client decided \d+ completes/).waitFor();
check('reconciliation pulls SampTrek sessions and the client decision', true);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('reconciliation');
await shot('30-reconciliation');

check(
  "a project's rewards show on its own page",
  await page
    .getByRole('cell', { name: /^s360-reward-/ })
    .first()
    .waitFor({ timeout: 15000 })
    .then(
      () => true,
      () => false,
    ),
);
await fitsEverywhere('quality and rewards of a project');

await page.getByRole('link', { name: 'Results', exact: true }).click();
await page.getByRole('heading', { name: 'Countries' }).waitFor();
check(
  'results show the funnel and incidence',
  await page.getByText('Completes ÷ (completes + terminates)', { exact: true }).isVisible(),
);
await shot('31-results');
await page.getByText('How long the survey takes').click();
await page.getByRole('heading', { name: 'Survey length' }).waitFor();
await page.getByText('Forecast: invitations still needed').click();
await page.getByText('Rates behind the forecast').waitFor();
await page.getByText('Every event', { exact: true }).click();
await page.getByRole('cell', { name: 'SampTrek S2S' }).first().waitFor();
await fitsEverywhere('results of a project');
await axe('results of a project');
await shot('32-results-all');

await page.goto(`${BASE}/live`);
await page.getByRole('heading', { name: 'All projects' }).waitFor();
await page.locator('tbody tr').first().waitFor();
await axe('live fieldwork');
await shot('33-live');

await page.goto(`${BASE}/quality`);
await page.getByText('Faster than the policy allows').first().waitFor();
check(
  'a speeder is flagged for a person to review, not rejected',
  (await page.getByRole('button', { name: 'Dismiss' }).count()) >= 1,
);
await axe('quality intelligence');
await shot('34-quality');

await page.goto(`${BASE}/rewards`);
await page.getByText('Booked by MADP', { exact: true }).waitFor();
check(
  'approved completes become reward events, never wallet credits',
  (await page.getByRole('cell', { name: /^s360-reward-/ }).count()) >= 1,
);
await axe('rewards');
await shot('35-rewards');

await page.goto(`${BASE}/invitations/recontact?project=${pid}`);
await page.getByRole('tab', { name: 'Recontact past participants' }).waitFor();
await page.selectOption('#rc-range', 'year');
await page.getByRole('heading', { name: 'Participants' }).waitFor();
await page.locator('tbody tr').first().waitFor();
check('past participants can be found by when they took part', (await page.locator('tbody tr').count()) >= 1);
await axe('recontact');
await shot('36-recontact');
await page.getByRole('tab', { name: 'Reinvite dropouts' }).click();
await page.getByRole('heading', { name: 'Dropouts' }).waitFor();
await page.getByLabel('Invited, never opened the link').check();
await page.locator('tbody input[type=checkbox]:not([disabled])').first().check();
await page.locator('tbody input[type=checkbox]:not([disabled])').nth(1).check();
await page.getByRole('button', { name: /^Reinvite 2$/ }).click();
await page.fill('#ri-reason', 'E2E reinvite');
await page.getByRole('button', { name: 'Reinvite', exact: true }).click();
await page.getByText(/^Reinvited 2/).waitFor();
check('picked dropouts are reinvited after the checks', true);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('reinvite');
await shot('37-reinvite');

await page.goto(`${BASE}/integrations/samptrek`);
await page.getByText('Webhook URL for SampTrek').waitFor();
await axe('SampTrek integration');
await shot('13-samptrek');
await page.selectOption('#sim-project', 'PRX10001');
await page.selectOption('#sim-status', 'HOLD');
await page.getByRole('button', { name: 'Send signed webhook' }).click();
await page.getByText('Signed webhook delivered').waitFor();
await openProject('PRX10001-S360');
await page.getByRole('heading', { name: 'On hold at SampTrek' }).waitFor();
check('a signed HOLD from SampTrek stops dispatch', await page.getByText('Samp360 DIY has stopped it').isVisible());
await shot('14-project-source-hold');

await page.goto(`${BASE}/developers`);
await page.getByText('project.status_changed').first().waitFor();
check('the webhook log shows the processed delivery', (await page.getByText('processed').count()) > 0);
await axe('webhook log');
await shot('15-webhook-log');

await page.goto(`${BASE}/redirects`);
await page.getByText('QUOTA_FULL').waitFor();
check(
  'redirect management lists all 8 SampTrek outcomes',
  (await page.getByRole('button', { name: /^Copy .* URL$/ }).count()) === 8,
);
await axe('redirects');
await shot('16-redirects');

// Module 26: SampIntel AI link, FIXTURE summary shown beside human sample, never added to it
await page.goto(`${BASE}/integrations/sampintel`);
await page.getByRole('heading', { name: 'SampIntel AI', exact: true }).waitFor();
await page.getByRole('button', { name: 'Save link' }).click();
await page.getByText('SampIntel link saved').waitFor();
await page.getByRole('button', { name: 'Check' }).click();
await page.locator('[data-testid=sampintel-status]').getByText('OK').waitFor();
check('the FIXTURE SampIntel link saves and checks ok', true);
await page.selectOption('select[aria-label="QA mode for PRX10001-S360"]', 'both_separate');
await page.fill('#qa-reason', 'E2E synthetic QA beside human sample');
await page.getByRole('dialog').getByRole('button', { name: 'Change mode' }).click();
await page.getByText('QA mode changed').waitFor();
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('SampIntel integration');
await shot('38-sampintel-link');
await openProject('PRX10001-S360');
const card = page.locator('[data-testid=synthetic-qa-card]');
await card.getByText('Synthetic sessions').waitFor();
check(
  'the project page shows the synthetic QA card, labelled and separate',
  (await card.getByText('Never counted as human sample', { exact: false }).count()) >= 1 &&
    (await card.getByText('Demo data').count()) >= 1,
);
await card.scrollIntoViewIfNeeded();
await shot('39-project-synthetic-qa');

// Phase 7: delivery and audience intelligence, Copilot, reports
await page.goto(`${BASE}/intelligence/delivery`);
await page.getByRole('heading', { name: 'Forecast' }).waitFor();
await page.locator('[data-testid=delivery-row]').first().waitFor();
await page
  .locator('[data-testid=delivery-row]', { hasText: 'PRX10001' })
  .getByRole('link', { name: 'PRX10001' })
  .click();
await page.getByText('Forecast: invitations still needed').click();
await page.locator('[data-testid=forecast-detail]').getByText('Rates behind the forecast').waitFor();
check(
  'the delivery forecast shows each rate with its sample and basis',
  (await page.locator('[data-testid=forecast-detail] tbody tr').count()) >= 3,
);
await page.goto(`${BASE}/intelligence/delivery`);
await page.locator('[data-testid=delivery-row]').first().waitFor();
await axe('delivery intelligence');
await shot('40-delivery');
await page.goto(`${BASE}/intelligence/audience`);
await page.getByRole('heading', { name: 'Panel performance' }).waitFor();
await page.locator('[data-testid=perf-row]').first().waitFor();
check(
  'audience intelligence lists panels with denominators',
  (await page.locator('[data-testid=perf-row]').count()) >= 2,
);
await axe('audience intelligence');
await shot('41-audience-intel');

await page.goto(`${BASE}/copilot`);
await page.getByRole('heading', { name: 'Copilot', exact: true }).waitFor();
const askCopilot = async (q) => {
  const n = await page.locator('[data-testid=copilot-turn]').count();
  await page.fill('#copilot-input', q);
  await page.getByRole('button', { name: 'Send' }).click();
  await page.locator('[data-testid=copilot-turn]').nth(n).waitFor();
  return page.locator('[data-testid=copilot-turn]').nth(n);
};
const t1 = await askCopilot('How many women in the UK are on Turn2Opinion?');
check(
  'the Copilot answers an audience count from a typed query',
  /unique people match/.test(await t1.locator('[data-testid=copilot-answer]').textContent()),
);
const t2 = await askCopilot('SELECT * FROM invitations');
check('the Copilot refuses SQL', (await t2.getByText('refused').count()) === 1);
await askCopilot('Is PRX10001 at risk?');
await page.mouse.move(5, 5);
await axe('copilot');
await shot('42-copilot');
await page.getByRole('button', { name: 'Open Copilot' }).click();
await page.getByRole('dialog').getByText('How many women in the UK are on Turn2Opinion?').first().waitFor();
check('the Copilot drawer shares the same conversation', true);
await shot('43-copilot-drawer');
await page.keyboard.press('Escape');

await page.goto(`${BASE}/reports`);
await page.getByRole('heading', { name: 'Reports' }).waitFor();
await page.getByRole('radio', { name: /^Quotas/ }).check({ force: true });
await page.selectOption('#r-format', 'csv');
await page.getByRole('button', { name: 'Export' }).click();
await page.locator('[data-testid=export-row]', { hasText: 'Quotas' }).getByRole('link', { name: 'Download' }).waitFor();
const dl = await page.evaluate(async () => {
  const l = await (await fetch('/api/v1/reports/exports')).json();
  const r = await fetch(`/api/v1/reports/exports/${l.items.find((x) => x.kind === 'quotas').id}/download`);
  return { type: r.headers.get('content-type'), text: await r.text() };
});
check(
  'a quotas CSV export is built and downloads',
  dl.type.startsWith('text/csv') && dl.text.includes('project,country,group,cell'),
);
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('reports');
await shot('44-reports');

// Time savers: copy setup and templates, email and chat alerts, the Copilot with your own AI
await page.goto(projectUrl);
await page.getByRole('toolbar').getByRole('button', { name: 'More' }).click();
await page.getByRole('menuitem', { name: 'Save as template' }).click();
await page.fill('#tpl-name', 'E2E wave template');
await page.getByRole('dialog').getByRole('button', { name: 'Save template' }).click();
await page.getByRole('dialog').waitFor({ state: 'hidden' });
await page.getByRole('toolbar').getByRole('button', { name: 'More' }).click();
await page.getByRole('menuitem', { name: 'Copy setup' }).click();
const tplOption = page.locator('#setup-source option', { hasText: 'E2E wave template' });
await tplOption.waitFor({ state: 'attached' });
check('a saved template is offered when copying setup', (await tplOption.count()) === 1);
await page.selectOption('#setup-source', {
  label: (await page.locator('#setup-source optgroup[label=Projects] option').first().textContent()).trim(),
});
await page
  .locator('[data-testid=setup-preview]')
  .getByText(/What will change|Left as it is|cannot set/)
  .first()
  .waitFor();
check('copying setup shows what will change before saving', true);
await axe('copy setup');
await shot('45-copy-setup');
await page.keyboard.press('Escape');

await page.goto(`${BASE}/notifications`);
const alertsCard = page.locator('[data-testid=alert-settings]');
await alertsCard.getByText('Email and chat alerts').waitFor();
await alertsCard.getByText('Email alerts', { exact: true }).click();
await page.locator('#al-preset').waitFor();
check('email alerts offer ready mail services', (await page.locator('#al-preset option').count()) >= 4);
await alertsCard.getByText('Slack, Google Chat or Teams', { exact: true }).click();
await page.locator('#al-url').waitFor();
check('chat alerts take an incoming webhook address', true);
await axe('alert settings');
await alertsCard.scrollIntoViewIfNeeded();
await shot('46-alerts');

await page.goto(`${BASE}/copilot`);
const aiCard = page.locator('[data-testid=copilot-ai]');
await aiCard.getByText('AI for the Copilot').waitFor();
check(
  'the Copilot says it answers by rules until an AI is added',
  (await aiCard.getByText('Rules only').count()) === 1,
);
await page.selectOption('#cai-preset', { index: 1 });
check('choosing a provider fills the API type and model', (await page.inputValue('#cai-model')).length > 0);
await axe('copilot AI');
await aiCard.scrollIntoViewIfNeeded();
await shot('47-copilot-ai');

await page.goto(`${BASE}/integrations/sampcode`);
await page.getByText('Connect SampCode in three steps').waitFor();
await page.getByRole('button', { name: 'Add connection' }).click();
await page.getByLabel('SampCode API key').fill('not-a-key');
check(
  'SampCode takes only its own kind of key',
  await page.getByLabel('SampCode API key').evaluate((i) => i.validity.patternMismatch),
);
await page.getByText('Demo data (made up)').click();
await axe('SampCode connection window');
await page.getByRole('dialog').getByRole('button', { name: 'Add connection' }).click();
const sampCode = page.getByTestId('sampcode-connection');
await sampCode.getByText('2 checked, 2 new').waitFor();
await axe('SampCode integration');
await fitsEverywhere('SampCode integration');
await shot('48-sampcode');
// The LIVE card has the set-up steps; nothing answers at this address, which the card must say too.
await page.getByRole('button', { name: 'Add connection' }).click();
await page.getByText('LIVE (real SampCode)').click();
await page.getByLabel('SampCode address').fill('https://sampcode.example.invalid');
await page.getByLabel('SampCode API key').fill(`zapx_${'a'.repeat(12)}_${'k'.repeat(32)}`);
await page.getByRole('dialog').getByRole('button', { name: 'Add connection' }).click();
const liveCode = sampCode.filter({ hasText: 'sampcode.example.invalid' });
await liveCode.getByText('1 problem').waitFor();
check(
  'the LIVE card lists what to do in SampCode',
  (await liveCode.getByRole('button', { name: /^Copy .* link$/ }).count()) === 4 &&
    (await liveCode.getByLabel('Signing secret').isVisible()),
);
await axe('SampCode set-up');
await fitsEverywhere('SampCode set-up');
await shot('50-sampcode-setup');
await liveCode.getByRole('button', { name: 'Turn off' }).click();
await liveCode.getByRole('button', { name: 'Turn on' }).waitFor();
await page.goto(`${BASE}/projects`);
await rows.first().waitFor();
await rows
  .filter({ hasText: /SC-\w+-S360/ })
  .filter({ hasText: 'Coffee' })
  .getByRole('link')
  .first()
  .click();
await page.getByTestId('flow').getByText('From SampCode').waitFor();
check(
  'a SampCode survey opens on the same project page, its link already there',
  (await page.getByRole('cell', { name: 'From SampCode' }).isVisible()) &&
    (await page.getByRole('button', { name: 'Launch', exact: true }).isVisible()),
);
check('it names SampCode, not SampTrek', !/SampTrek/.test(await page.getByRole('main').innerText()));
await noClient('SampCode project');
await axe('SampCode project');
await fitsEverywhere('SampCode project');
await shot('49-sampcode-project');

const done = await ctx.newPage();
await done.goto(`${BASE}/done/quota-full`);
check(
  'respondent landing page works without signing in',
  await done.getByRole('heading', { name: 'This survey is full' }).isVisible(),
);
await done.close();

// 8. Colours and style: chosen in the panel, kept for the person, and every theme readable in light and dark
await page.goto(`${BASE}/dashboard`);
await page.getByRole('button', { name: 'Colours and style' }).click();
await page
  .getByRole('radio', { name: /Sunset/ })
  .or(page.getByRole('button', { name: /Sunset/ }))
  .first()
  .click();
const themeNow = () => page.evaluate(() => document.documentElement.dataset.theme);
check('a theme is only tried until it is applied', (await themeNow()) === 'royal');
await axe('colours and style');
await shot('08-look');
await page.getByRole('button', { name: 'Apply' }).click();
await page.waitForFunction(() => document.documentElement.dataset.theme === 'sunset');
await page.waitForLoadState('networkidle');
await ctx.clearCookies({ name: 's360-look' });
await page.reload();
await page.getByRole('heading', { name: 'Connections' }).waitFor();
await page.waitForFunction(() => document.documentElement.dataset.theme === 'sunset');
check('the look is kept with the account, not only in this browser', true);
const setLook = (theme, mode) =>
  page.evaluate(
    async (v) => {
      const me = await (await fetch('/api/v1/auth/me')).json();
      const r = await fetch('/api/v1/auth/me/look', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', 'x-s360-csrf': '1' },
        body: JSON.stringify({ ...me.look, ...v }),
      });
      if (!r.ok) throw new Error(`look ${r.status}`);
    },
    { theme, mode },
  );
for (const t of ['aurora', 'emerald', 'sunset', 'cyber', 'arctic', 'midnight', 'nature', 'cosmic', 'ocean', 'royal'])
  for (const mode of ['dark', 'light']) {
    await setLook(t, mode);
    await page.goto(`${BASE}/dashboard`);
    await page.getByRole('heading', { name: 'Connections' }).waitFor();
    await page.waitForFunction((v) => document.documentElement.dataset.theme === v, t);
    await axe(`home (${t}, ${mode})`);
    await shot(`09-theme-${t}-${mode}`);
  }
for (const [what, path] of [
  ['a project', `/projects/${pid}`],
  ['projects', '/projects'],
  ['automation', `/automation?project=${pid}`],
  ['reports', '/reports'],
  ['settings', '/settings'],
  ['find people', '/audience/finder'],
]) {
  await setLook('cosmic', 'dark');
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle');
  await axe(`${what} (dark)`);
}
await setLook('royal', 'light');

// 8b. Help, and a request to the admins
await page.goto(`${BASE}/help`);
await page.getByLabel('Search the answers and guides').fill('launch');
await page.getByText('Does Launch send mails to people?').click();
check('help finds an answer', await page.getByText('Only to as many people as you type').isVisible());
await page.getByRole('button', { name: 'Clear the search' }).click();
await axe('help');
await shot('50-help');
await page.getByRole('button', { name: /^Launch a project/ }).click();
check('a guide shows its steps', (await page.getByRole('dialog').getByRole('listitem').count()) === 6);
await axe('a guide');
await page.keyboard.press('Escape');
await fitsEverywhere('help');
await page.getByRole('link', { name: 'Ask for support' }).click();
await page.getByRole('button', { name: 'Ask for support' }).click();
await page.fill('#s-subject', 'DEMO question');
await page.fill('#s-message', 'DEMO: how do I change the quiet hours?');
await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
await page.fill('#s-reply', 'DEMO: found it under Automation.');
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.getByRole('list', { name: 'Messages' }).getByText('DEMO: found it under Automation.').waitFor();
await axe('support request');
await shot('51-support');
await page.getByRole('button', { name: 'Close the request' }).click();
await page.getByRole('button', { name: 'Open it again' }).waitFor();
check('a support request can be written, answered and closed', true);

// 8b2. The logo in the browser tab, and the pictures: they move, but not when no motion is wanted
for (const u of ['/icon.svg', '/apple-icon.png', '/manifest.webmanifest', '/icons/192.png'])
  check(
    `${u} is served`,
    (await page.request.get(BASE + u)).headers()['content-type']?.match(/image|manifest/) != null,
  );
for (const reducedMotion of ['no-preference', 'reduce']) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  const p = await c.newPage();
  await p.goto(`${BASE}/guide`);
  await p.locator('canvas.dots').first().waitFor();
  // The dots are drawn on a canvas: more than one picture within three seconds means that they move.
  const frames = new Set();
  if (reducedMotion === 'reduce') await p.waitForTimeout(600);
  for (let i = 0; i < 12; i++) {
    frames.add(await p.evaluate(() => document.querySelector('canvas.dots').toDataURL()));
    await p.waitForTimeout(250);
  }
  check(
    reducedMotion === 'reduce' ? 'with reduced motion the dots stand still' : 'the dots move',
    frames.size > 1 === (reducedMotion !== 'reduce'),
    `${frames.size} pictures`,
  );
  await c.close();
}

// 8c. Asking for an account, the approval, and a forgotten password
const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const guest = await guestCtx.newPage();
guest.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
const mail = `new-${stamp}@demo.example.invalid`;
const guestAxe = async (label) => {
  await guest.waitForTimeout(1200);
  await guest.addScriptTag({ content: AXE });
  const bad = await guest.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const out = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag22aa'] });
    return out.violations
      .filter((v) => ['serious', 'critical'].includes(v.impact))
      .map((v) => `${v.id}: ${v.nodes[0].target.join(' ')} ${v.nodes[0].failureSummary}`);
  });
  check(`axe: no serious or critical issues on ${label}`, bad.length === 0, bad.join(', '));
};
await guest.goto(`${BASE}/guide`);
await guestAxe('public help');
await guest.goto(`${BASE}/login`);
await guest.getByRole('link', { name: 'Ask for one' }).click();
await guest.getByRole('button', { name: 'Next' }).click();
check('sign-up names what is missing', await guest.getByText('Enter your full name').isVisible());
await guestAxe('sign-up');
await guest.fill('#name', 'DEMO New Colleague');
await guest.fill('#email', mail);
await guest.getByRole('button', { name: 'Next' }).click();
await guest.fill('#tenant', 'demo');
await guest.getByRole('button', { name: 'Next' }).click();
await guest.fill('#password', 'demo-colleague-password-1');
await guest.fill('#again', 'demo-colleague-password-2');
await guest.getByRole('checkbox').check();
await guest.getByRole('button', { name: 'Send my request' }).click();
check('two different passwords are refused', await guest.getByText('The two passwords are not the same').isVisible());
await guest.fill('#again', 'demo-colleague-password-1');
await guest.getByRole('button', { name: 'Send my request' }).click();
await guest.getByRole('heading', { name: 'Your request is on its way' }).waitFor();
if (SHOTS) await guest.screenshot({ path: `${SHOTS}/52-signup-sent.png` });
const guestSignIn = async (password) => {
  await guest.goto(`${BASE}/login`);
  await guest.fill('#tenant', 'demo');
  await guest.fill('#email', mail);
  await guest.fill('#password', password);
  await guest.click('button[type=submit]');
};
await guestSignIn('demo-colleague-password-1');
await guest.getByText('Workspace, e-mail or password is wrong').waitFor();
check('nobody gets in before an admin approves', true);
await page.goto(`${BASE}/users?tab=requests`);
const asked = page.getByRole('listitem').filter({ hasText: mail }).first();
await asked.waitFor();
check('an unconfirmed address is pointed out', await asked.getByText('The address is not confirmed').isVisible());
await axe('account requests');
await shot('53-requests');
await asked.getByRole('button', { name: 'Approve' }).click();
await page.getByRole('checkbox', { name: 'Quality Analyst' }).check();
await page.getByRole('button', { name: 'Let them in' }).click();
await asked.getByText('Approved').waitFor();
await guestSignIn('demo-colleague-password-1');
await guest.waitForSelector('#code');
check('after the approval the new person can sign in', true);
await guest.goto(`${BASE}/forgot`);
await guest.fill('#tenant', 'demo');
await guest.fill('#email', mail);
await guest.getByRole('button', { name: 'Send me a link' }).click();
await guest.getByRole('heading', { name: 'Thank you' }).waitFor();
await page.goto(`${BASE}/users`);
await page.getByRole('row').filter({ hasText: mail }).getByRole('button', { name: 'Password link' }).click();
const link = await page.getByTestId('password-link').textContent();
await page.keyboard.press('Escape');
await guest.goto(`${BASE}/reset${link.slice(link.indexOf('#'))}`);
await guest.fill('#password', 'demo-colleague-password-9');
await guest.fill('#again', 'demo-colleague-password-9');
await guestAxe('new password');
await guest.getByRole('button', { name: 'Save the new password' }).click();
await guest.getByRole('heading', { name: 'Your new password is set' }).waitFor();
await guestSignIn('demo-colleague-password-9');
await guest.waitForSelector('#code');
check('a password link sets a new password', true);
for (const w of [360, 768, 1024, 1280, 1920])
  for (const path of ['/login', '/signup', '/forgot', '/guide']) {
    await guest.setViewportSize({ width: w, height: 800 });
    await guest.goto(`${BASE}${path}`);
    const wide = await guest.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) check(`${path} fits at ${w}`, false, `${wide} px too wide`);
  }
check('the pages before signing in fit every width', true);
await guestCtx.close();

// 9. Phone width
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/dashboard`);
await page.getByRole('button', { name: 'Open navigation' }).click();
await page.getByRole('dialog').getByRole('link', { name: 'Settings', exact: true }).click();
await page.waitForURL(`${BASE}/settings`);
await page.getByRole('link', { name: /People and roles/ }).click();
await page.waitForURL(`${BASE}/users`);
check('mobile navigation works', true);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('no horizontal page scroll at phone width', !overflow);
await page.goto(`${BASE}/dashboard`);
await page.getByRole('heading', { name: 'Connections' }).waitFor();
await shot('10-mobile');

// 10. The other main pages at every width, then sign out
await page.setViewportSize({ width: 1440, height: 900 });
for (const [what, path] of [
  ['home', '/dashboard'],
  ['settings', '/settings'],
  ['automation', `/automation?project=${pid}`],
  ['find people', '/audience/finder'],
  ['reports', '/reports'],
  ['people and roles', '/users'],
  ['SampTrek page', '/integrations/samptrek'],
  ['project people', `/projects/${pid}/audience`],
  ['project results', `/projects/${pid}/results`],
]) {
  await page.goto(`${BASE}${path}`);
  await page.waitForLoadState('networkidle');
  await fitsEverywhere(what);
}
await page.getByRole('button', { name: 'Account menu' }).click();
await page.getByRole('menuitem', { name: 'Sign out' }).click();
await page.waitForURL(/\/login/);
check('sign out returns to sign-in', true);
// Pages carry who is signed in, so the next person in the same tab must never see the last one's.
await page.goBack();
await page.waitForURL(/\/login/);
check(
  'Back after signing out asks to sign in again',
  !(await page.locator('body').innerText()).includes('Tenant Admin'),
);
await page.fill('#tenant', 'demo');
await page.fill('#email', 'read_only@demo.example.invalid');
await page.fill('#password', PASSWORD);
await page.click('button[type=submit]');
await page.waitForSelector('#code');
const nextSecret = (await page.locator('code.font-mono').first().textContent()).trim();
await page.fill('#code', new TOTP({ secret: Secret.fromBase32(nextSecret), period: 30, digits: 6 }).generate());
await page.click('button[type=submit]');
await greeting.waitFor();
check('the film comes once for each person', (await greeting.getAttribute('data-kind')) === 'story');
check('the greeting is not for the last person', !(await greeting.innerText()).includes('Tenant Admin'));
await page.keyboard.press('Escape');
await greeting.waitFor({ state: 'detached' });
await page.getByRole('button', { name: 'Account menu' }).click();
check(
  'the next person in the same tab gets their own account',
  (await page.getByRole('menu').innerText()).includes('read_only@demo.example.invalid'),
);

check(
  'no console errors',
  consoleErrors.filter((e) => !e.includes('401')).length === 0,
  consoleErrors.slice(0, 3).join(' | '),
);
check('no Content-Security-Policy violations', cspViolations.length === 0, cspViolations.slice(0, 2).join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
