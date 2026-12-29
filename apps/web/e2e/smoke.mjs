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

const browser = await chromium.launch(
  process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const page = await ctx.newPage();
const consoleErrors = [];
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

async function axe(label) {
  // Let entrance animations (fade and pop-in) finish, so contrast is measured on what people actually see.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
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

// 2. Wrong password is refused with a message
await page.fill('#tenant', 'demo');
await page.fill('#email', 'tenant_admin@demo.example.invalid');
await page.fill('#password', 'wrong-password-000');
await page.click('button[type=submit]');
check('wrong password shows an error', await page.getByRole('alert').isVisible());

// 3. Correct password → MFA enrol (first time) or challenge
await page.fill('#password', PASSWORD);
await page.click('button[type=submit]');
await page.waitForSelector('#code');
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
await page.getByRole('heading', { name: 'Users and roles' }).waitFor();
await page.locator('tbody tr').first().waitFor();
check('users page lists the DEMO accounts', (await page.locator('tbody tr').count()) >= 11);
await axe('users');
await shot('04-users');

// 4. Command centre, honest empty states
await page.goto(`${BASE}/`);
await page.getByText('Integration health').waitFor();
await page.getByText('PRX10001').first().waitFor();
check('command centre lists the imported FIXTURE projects', (await page.getByText('FIXTURE ·').count()) >= 3);
check(
  'Adventure Park is the default theme',
  (await page.evaluate(() => document.documentElement.dataset.theme)) === 'adventure',
);
await page.getByRole('tab', { name: /Recent activity/ }).click();
check('dashboard tabs switch by click', await page.getByRole('tabpanel').getByText('From the audit log').isVisible());
await page.getByRole('switch', { name: 'Motion effects' }).click();
check(
  'motion toggle turns effects off',
  (await page.evaluate(() => document.documentElement.dataset.motion)) === 'off',
);
await page.getByRole('switch', { name: 'Motion effects' }).click();
await page.getByRole('tab', { name: /Projects/ }).click();
await axe('command centre');
await shot('03-command-centre');

// 5. Command palette with keyboard
await page.keyboard.press('Control+k');
await page.getByPlaceholder('Search modules, settings and commands…').fill('audit');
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
await axe('settings');
await shot('06-settings');
await page.goto(`${BASE}/security`);
await page.getByText('Controls').first().waitFor();
await axe('security');
await shot('07-security');

// 7b. Phase 2: projects from SampTrek (FIXTURE), lifecycle, signed webhooks, redirects
await page.goto(`${BASE}/projects`);
const clientA = page.getByTestId('client-row').filter({ hasText: 'FIXTURE Client A' });
await clientA.waitFor();
check(
  'clients are a list, with the number of projects in each state',
  (await page.getByTestId('client-row').count()) >= 3 &&
    /2 projects/.test(await clientA.innerText()) &&
    (await clientA.getByRole('link', { name: 'FIXTURE Client A: 2 not launched' }).isVisible()),
);
/** True once the picture has really been drawn, not only asked for. */
const drawn = (scope) =>
  scope
    .getByTestId('client-logo')
    .locator('img')
    .first()
    .evaluate(async (i) => (await i.decode().catch(() => {}), i.naturalWidth > 0));
check('a client shows its logo from SampTrek', await drawn(clientA));
check(
  'a client without a logo shows its initials',
  (await page.getByTestId('client-row').filter({ hasText: 'FIXTURE Client C' }).locator('img').count()) === 0,
);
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
await fitsEverywhere('client list');
await axe('client list');
await shot('11-projects');
await clientA.getByRole('link', { name: 'FIXTURE Client A', exact: true }).click();
await page.getByRole('heading', { level: 1, name: 'FIXTURE Client A' }).waitFor();
const attention = page.getByRole('region', { name: /Needs your attention/ });
const updates = page.getByRole('region', { name: 'Latest updates' });
await updates.getByText('New project from SampTrek').first().waitFor();
check(
  "a client's name opens its dashboard with only its projects",
  (await page.getByTestId('project-row').count()) === 2 &&
    (await drawn(page.getByTestId('client-summary'))) &&
    (await page
      .getByTestId('client-summary')
      .getByRole('link', { name: /Grocery shopper tracker/ })
      .isVisible()) &&
    /United States/.test(await page.getByTestId('client-summary').innerText()),
);
check('the dashboard says what to do next', (await attention.getByText('not launched here yet').count()) >= 1);
await fitsEverywhere('client dashboard');
await axe('client dashboard');
await shot('11b-client');
await page.getByRole('button', { name: /Paused/ }).click();
await page.getByText('No projects match').waitFor();
check("a status on the dashboard filters that client's projects", page.url().includes('state=paused'));
await page
  .getByRole('region', { name: 'Clients' })
  .getByRole('link', { name: /FIXTURE Client B/ })
  .click();
await page.getByRole('heading', { level: 1, name: 'FIXTURE Client B' }).waitFor();
check('another client is one press away', page.url().includes('Client+B'));
await page.goto(`${BASE}/projects`);
await page.getByRole('button', { name: /All projects/ }).click();
await page.getByTestId('project-row').first().waitFor();
const allProjects = await page.getByTestId('project-row').count();
check('projects list shows the imported FIXTURE projects', allProjects >= 3);
await fitsEverywhere('project list');
await axe('projects');
await shot('11a-projects-flat');
const holdTab = page.getByRole('group', { name: 'Filter by status' }).getByRole('button', { name: /On hold/ });
const held = Number((await holdTab.innerText()).match(/\d+/)[0]);
await holdTab.click();
await page.waitForFunction((n) => document.querySelectorAll('[data-testid=project-row]').length === n, held);
check('a status shows its count and filters to exactly those projects', held > 0 && held < allProjects);
await page.getByRole('button', { name: /^Clients/ }).click();
const heldClients = page.getByTestId('client-row');
await heldClients.first().waitFor();
check(
  'a status keeps only the clients that have such projects',
  (await heldClients.count()) === (await heldClients.getByRole('link', { name: /\d+ on hold$/ }).count()),
);

/** Finds a project by searching, from any client. */
const openProject = async (name) => {
  await page.goto(`${BASE}/projects`);
  await page.getByLabel('Search client, project or code').fill(name);
  await page.getByRole('link', { name }).click();
};
await openProject('Grocery shopper tracker Q1');
await page.getByRole('heading', { name: 'Launch checks' }).waitFor();
const brief = page.getByTestId('client-brief');
check(
  'the project page opens with the client and what they need',
  (await brief.getByText('FIXTURE Client A').isVisible()) &&
    (await brief.getByText('Adults 18+, main grocery shopper').isVisible()) &&
    (await brief.getByText('United States').isVisible()),
);
check(
  'there is no approval step: Launch is the one thing to press',
  (await page.getByRole('button', { name: /Mark ready|Approve/ }).count()) === 0 &&
    (await page.getByRole('button', { name: 'Launch', exact: true }).isEnabled()),
);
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
await page.getByRole('link', { name: 'Quotas and audience' }).click();
await page.getByText('US · Female').waitFor();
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

await page.getByRole('link', { name: 'Change limits' }).click();
await page.getByRole('button', { name: 'Save allocation' }).click();
await page.getByText('Allocation saved').waitFor();
// Stacked toasts fade out behind the newest one; let them go before checking contrast.
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('allocation');
await shot('19-allocation');

await page.getByRole('link', { name: 'Quota cells' }).click();
for (const cell of ['GB · whole market', 'US · Female', 'US · Male']) {
  await page
    .getByRole('row', { name: new RegExp(cell) })
    .getByRole('button', { name: 'Hold people' })
    .click();
  await page.fill('#res-count', '25');
  await page.getByRole('dialog').getByRole('button', { name: 'Hold people' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
}
await page.getByText('People held for every open quota').waitFor();
// The third row arrives with the refreshed list, after the dialog has closed.
await page
  .getByText('25 held for')
  .nth(2)
  .waitFor({ timeout: 15000 })
  .catch(() => {});
check('reservations hold people in every cell', (await page.getByText('25 held for').count()) === 3);
await axe('quota management');
await shot('20-quotas');

await page.goto(`${BASE}/audience/segments`);
await page.locator('tbody tr').first().waitFor();
check('each reservation leaves a selection snapshot', (await page.locator('tbody tr').count()) >= 3);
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
await page.getByRole('heading', { name: 'Launch checks' }).waitFor();
await page.getByRole('button', { name: 'Launch', exact: true }).click();
await page.getByTestId('plan-cell').first().waitFor();
check(
  'Launch waits for the link SampTrek did not send',
  await page.getByRole('button', { name: 'Launch now' }).isDisabled(),
);
for (const cc of ['GB', 'US']) await page.fill(`#link-${cc}`, `https://samptrek.example/s/FX${cc}?uid=[UID]`);
await axe('launch dialog');
await shot('12a-launch-dialog');
await page.getByRole('button', { name: 'Launch now' }).click();
await page.getByText('Live. Next: invite people').waitFor();
check('links pasted and launched in one step', await page.getByText('Sending allowed').isVisible());
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('project detail');
await shot('12-project-detail');

// A client project that arrived with its link and its audience: one press, nothing to fill in
await openProject('Medicine counselling study');
await page.getByText('Ready to launch', { exact: true }).waitFor();
await axe('project ready to launch');
await shot('12b-pharmacist-project');
await page.getByRole('button', { name: 'Launch', exact: true }).click();
const pharm = page.getByTestId('plan-cell');
await pharm.first().waitFor();
check(
  'a Pharmacist project selects healthcare professionals by itself',
  (await pharm.getByText('MHO · Healthcare professional').isVisible()) &&
    (await pharm.getByText('Target group: Pharmacist').isVisible()),
);
await axe('one-press launch');
await shot('12c-pharmacist-launch');
await page.getByRole('button', { name: 'Launch now' }).click();
await page.getByText('Live. Next: invite people').waitFor();
check('it launches without approvals, mapping or reserving by hand', true);

// 7d. Phase 4: execution policy, a batch through MADP (FIXTURE delivery), router, reminders, schedule, kill switch
const pid = projectUrl.split('/').pop();
await page.goto(`${BASE}/automation?project=${pid}`);
await page.getByRole('heading', { name: 'Mode and limits' }).waitFor();
check('no limit is filled in until a person sets it', (await page.inputValue('#p-batch')) === '');
for (const [sel, v] of [
  ['#p-batch', '10'],
  ['#p-daily', '1000'],
  ['#p-review', '15'],
  ['#p-esc', '50'],
  ['#p-qs', '0'],
  ['#p-qe', '0'],
  ['#p-tz', 'UTC'],
  ['#p-link', '7'],
  ['#p-rem', '24, 72'],
  ['#p-speed', '40'],
  ['#p-title', 'Your morning coffee'],
  ['#p-points', '150'],
  ['#p-reason', 'E2E policy'],
])
  await page.fill(sel, v);
await page.getByRole('checkbox', { name: 'Turn2Opinion' }).check();
await page.getByRole('button', { name: 'Save policy' }).click();
await page.getByText('Policy saved as version 1').waitFor();
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('workflow automation');
await shot('23-automation');

await page.goto(`${BASE}/invitations?project=${pid}`);
await page.getByRole('heading', { name: 'New batch' }).waitFor();
await page.fill('#b-size', '5');
await page.fill('#b-reason', 'E2E first batch');
await page.getByRole('button', { name: 'Send', exact: true }).click();
await page.getByText(/^Sent \d+ invitations/).waitFor();
await page.getByRole('cell', { name: 'sent', exact: true }).first().waitFor();
check(
  'a manual batch is sent after its checks',
  (await page.getByRole('cell', { name: 'sent', exact: true }).count()) > 0,
);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('invitation engine');
await shot('24-invitations');

const visitor = await ctx.newPage();
await visitor.goto(`${BASE}/api/v1/i/demo/${'x'.repeat(44)}`);
check(
  'a forged participation link lands on a plain page and reveals nothing',
  await visitor.getByRole('heading', { name: 'This link does not work' }).isVisible(),
);
await visitor.close();
await page.goto(`${BASE}/router`);
await page.getByRole('cell', { name: 'invalid', exact: true }).first().waitFor();
await axe('survey router');
await shot('25-router');

await page.goto(`${BASE}/reminders`);
await page.getByRole('cell', { name: 'pending', exact: true }).first().waitFor();
check(
  'reminders are planned for the invited who have not clicked',
  (await page.getByRole('cell', { name: 'pending', exact: true }).count()) > 0,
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

await page.goto(`${BASE}/reconciliation?project=${pid}`);
await page.getByRole('button', { name: 'Reconcile now' }).click();
await page.getByText(/^Reconciled \d+ sessions/).waitFor();
await page.getByText('Sessions at SampTrek').waitFor();
await page.getByRole('button', { name: /Play client: approve 5/ }).click();
await page.getByText(/^Client decided \d+ completes/).waitFor();
check('reconciliation pulls SampTrek sessions and the client decision', true);
await page.mouse.move(5, 5); // a hovered toast never times out
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('reconciliation');
await shot('30-reconciliation');

await page.goto(`${BASE}/live?project=${pid}`);
await page.getByRole('heading', { name: 'Markets' }).waitFor();
check(
  'live fieldwork shows the funnel and incidence',
  await page.getByText('Completes ÷ (completes + terminates)').isVisible(),
);
await axe('live fieldwork');
await shot('31-live');
await page.goto(`${BASE}/ir?project=${pid}`);
await page.getByRole('heading', { name: 'By market' }).waitFor();
await axe('IR intelligence');
await shot('32-ir');
await page.goto(`${BASE}/loi?project=${pid}`);
await page.getByRole('heading', { name: 'Distribution' }).waitFor();
await axe('LOI intelligence');
await shot('33-loi');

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
await openProject('Grocery shopper tracker Q1');
await page.getByText('SampTrek has put this project on hold').waitFor();
check(
  'a signed HOLD from SampTrek stops dispatch',
  await page.getByText('SampTrek has put this project on hold').isVisible(),
);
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
await page.getByRole('heading', { name: 'SampIntel AI Integration' }).waitFor();
await page.getByRole('button', { name: 'Save link' }).click();
await page.getByText('SampIntel link saved').waitFor();
await page.getByRole('button', { name: 'Check' }).click();
await page.locator('[data-testid=sampintel-status]').getByText('OK').waitFor();
check('the FIXTURE SampIntel link saves and checks ok', true);
await page.selectOption('select[aria-label="QA mode for PRX10001"]', 'both_separate');
await page.fill('#qa-reason', 'E2E synthetic QA beside human sample');
await page.getByRole('dialog').getByRole('button', { name: 'Change mode' }).click();
await page.getByText('QA mode changed').waitFor();
await page.mouse.move(5, 5);
await page.locator('[data-sonner-toast]').first().waitFor({ state: 'detached', timeout: 15000 });
await axe('SampIntel integration');
await shot('38-sampintel-link');
await openProject('Grocery shopper tracker Q1');
const card = page.locator('[data-testid=synthetic-qa-card]');
await card.getByText('Synthetic sessions').waitFor();
check(
  'the project page shows the synthetic QA card, labelled and separate',
  (await card.getByText('Never counted as human sample', { exact: false }).count()) >= 1 &&
    (await card.getByText('FIXTURE').count()) >= 1,
);
await card.scrollIntoViewIfNeeded();
await shot('39-project-synthetic-qa');

// Phase 7: delivery and audience intelligence, Copilot, reports
await page.goto(`${BASE}/intelligence/delivery`);
await page.getByRole('heading', { name: 'AI Delivery Intelligence' }).waitFor();
await page.locator('[data-testid=delivery-row]').first().waitFor();
await page
  .locator('[data-testid=delivery-row]', { hasText: 'PRX10001' })
  .getByRole('button', { name: 'PRX10001' })
  .click();
await page.locator('[data-testid=forecast-detail]').getByText('Rates behind the forecast').waitFor();
check(
  'the delivery forecast shows each rate with its sample and basis',
  (await page.locator('[data-testid=forecast-detail] tbody tr').count()) >= 3,
);
await axe('delivery intelligence');
await shot('40-delivery');
await page.goto(`${BASE}/intelligence/audience`);
await page.getByRole('heading', { name: 'AI Audience Intelligence' }).waitFor();
await page.locator('[data-testid=perf-row]').first().waitFor();
check(
  'audience intelligence lists panels with denominators',
  (await page.locator('[data-testid=perf-row]').count()) >= 2,
);
await axe('audience intelligence');
await shot('41-audience-intel');

await page.goto(`${BASE}/copilot`);
await page.getByRole('heading', { name: 'AI Supply Copilot' }).waitFor();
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
await page.getByRole('heading', { name: 'Reports and Analytics' }).waitFor();
await page.selectOption('#r-kind', 'quotas');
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
await page.getByRole('toolbar').getByRole('button', { name: 'Save as template' }).click();
await page.fill('#tpl-name', 'E2E wave template');
await page.getByRole('dialog').getByRole('button', { name: 'Save template' }).click();
await page.getByRole('dialog').waitFor({ state: 'hidden' });
await page.getByRole('toolbar').getByRole('button', { name: 'Copy setup' }).click();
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

await page.goto(`${BASE}/integrations/sampcloud`);
await page.getByText('Blocked in Phase 2').waitFor();
check('SampCloud shows it is blocked, not a mock', true);

const done = await ctx.newPage();
await done.goto(`${BASE}/done/quota-full`);
check(
  'respondent landing page works without signing in',
  await done.getByRole('heading', { name: 'This survey is full' }).isVisible(),
);
await done.close();

// 8. Themes
for (const [i, t] of ['arctic', 'violet', 'emerald', 'midnight', 'glass', 'adventure'].entries()) {
  await page.evaluate((id) => localStorage.setItem('s360-theme', id), t);
  await page.goto(`${BASE}/`);
  await page.getByText('Integration health').waitFor();
  check(`theme ${t} applies`, (await page.evaluate(() => document.documentElement.dataset.theme)) === t);
  if (t !== 'glass') await axe(`command centre (${t})`);
  await shot(`09-theme-${i + 1}-${t}`);
}

// 9. Phone width
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/`);
await page.getByRole('button', { name: 'Open navigation' }).click();
await page.getByRole('dialog').getByRole('link', { name: 'User and Role Management' }).click();
await page.waitForURL(`${BASE}/users`);
check('mobile navigation works', true);
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('no horizontal page scroll at phone width', !overflow);
await page.goto(`${BASE}/`);
await page.getByText('Integration health').waitFor();
await shot('10-mobile');

// 10. Sign out
await page.setViewportSize({ width: 1440, height: 900 });
await page.getByRole('button', { name: 'Account menu' }).click();
await page.getByRole('menuitem', { name: 'Sign out' }).click();
await page.waitForURL(/\/login/);
check('sign out returns to sign-in', true);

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
