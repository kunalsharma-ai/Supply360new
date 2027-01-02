// Browser check of the Console Admin on a running stack (API with the Console switched on, web) with the DEMO tenant.
// Usage: E2E_PASSWORD=… CONSOLE_EMAIL=… CONSOLE_PASSWORD=… [E2E_BASE_URL=…] [SCREENSHOTS=dir] node e2e/console.mjs
// Starts and ends with subscriptions off. It makes two workspaces, one plan and one admin of its own, so run it on a throwaway database only.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Secret, TOTP } from 'otpauth';

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3000';
const { E2E_PASSWORD, CONSOLE_EMAIL, CONSOLE_PASSWORD, SCREENSHOTS: SHOTS } = process.env;
if (!E2E_PASSWORD || !CONSOLE_EMAIL || !CONSOLE_PASSWORD)
  throw new Error('E2E_PASSWORD, CONSOLE_EMAIL and CONSOLE_PASSWORD are required');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const RUN = Date.now().toString(36).slice(-5);

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const code = (secret) => new TOTP({ secret: Secret.fromBase32(secret), period: 30, digits: 6 }).generate();
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH });
const open = async (options = {}) => {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: SHOTS ? 2 : 1,
    reducedMotion: 'reduce',
    ...options,
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10_000);
  p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`));
  // Calls that are meant to be refused (401 before the sign-in) are not errors; a 5xx or a React warning is.
  p.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  p.on('response', (r) => r.status() >= 500 && errors.push(`${r.status()} ${r.url()}`));
  return p;
};
const page = await open();
process.on('uncaughtException', async (e) => {
  console.error(e.message, errors.slice(-5));
  console.error((await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 1200));
  await page.screenshot({ path: `${SHOTS ?? '/tmp'}/failure.png` }).catch(() => {});
  process.exit(1);
});
const shot = (name, p = page) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });
const settle = (p) => p.waitForLoadState('networkidle').then(() => p.waitForTimeout(300));
async function audit(label, p = page) {
  await p.addScriptTag({ content: AXE });
  const bad = await p.evaluate(async () =>
    // eslint-disable-next-line no-undef
    (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag22aa'] })).violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' '))}`),
  );
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(`${label}: readable for everybody, nothing sticks out`, !bad.length && wide <= 0, [...bad, wide].join(' | '));
}
const toast = (text, p = page) => p.getByText(text).first().waitFor();
const button = (name, p = page) => p.getByRole('button', { name, exact: true });
const dialog = (p = page) => p.getByRole('dialog');

async function signIn(p, email, password) {
  await p.goto(`${BASE}/console/login`);
  await p.fill('#email', email);
  await p.fill('#password', password);
  await p.click('button[type=submit]');
  const secret = (await p.locator('code.font-mono').textContent()).trim();
  await p.fill('#code', code(secret));
  return secret;
}

// Sign-in
await page.goto(`${BASE}/console/workspaces`);
await page.waitForURL(/\/console\/login/);
check('signed out, the Console asks to sign in', true);
await settle(page);
await shot('01-sign-in');
await audit('sign-in');
await page.fill('#email', CONSOLE_EMAIL);
await page.fill('#password', 'not-the-password');
await page.click('button[type=submit]');
await page.getByText('E-mail or password is wrong').waitFor();
check('a wrong password is refused', true);
await signIn(page, CONSOLE_EMAIL, CONSOLE_PASSWORD);
await shot('02-two-step');
await page.click('button[type=submit]');
await page.getByTestId('console-numbers').waitFor();
check('password and code open the overview', true);

// Free, as it starts: a workspace without a plan, and a price for one project
const firstAdmin = async (link, email) => {
  const p = await open();
  await p.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
  await p.fill('#password', E2E_PASSWORD);
  await p.locator('input[type=password]').nth(1).fill(E2E_PASSWORD);
  await p.click('button[type=submit]');
  await p.getByText('Your new password is set').waitFor();
  await p.goto(`${BASE}/login`);
  await p.fill('#email', email);
  await p.fill('#password', E2E_PASSWORD);
  check('the e-mail address is enough to sign in', (await p.locator('#tenant').count()) === 0);
  await p.click('button[type=submit]');
  await p.fill('#code', code((await p.locator('code.font-mono').first().textContent()).trim()));
  await p.click('button[type=submit]');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return p;
};
const skipTour = (p) =>
  p
    .getByRole('button', { name: 'Go to my work' })
    .click({ timeout: 4000 })
    .catch(() => {});
await page.goto(`${BASE}/console/workspaces`);
await button('New workspace').click();
check('while the app is free, nobody is asked for a plan', (await page.locator('form [name=planId]').count()) === 0);
await dialog().getByLabel('Company').fill(`Free ${RUN}`);
await page.fill('form [name=adminName]', 'Farid Free');
await page.fill('form [name=adminEmail]', `farid-${RUN}@example.com`);
await button('Create').click();
const freeLink = await dialog().getByLabel('One-time link').inputValue();
await button('Done').click();
await page.waitForURL(/\/console\/workspaces\/[0-9a-f-]{36}/);
await settle(page);
check(
  'and no page of a workspace speaks of a plan or a limit',
  !/\bplan\b|limit|trial|subscription/i.test(await page.locator('main').innerText()),
);
const client = await firstAdmin(freeLink, `farid-${RUN}@example.com`);
await client.goto(`${BASE}/prices`);
await skipTour(client);
await button('Ask for a price', client).first().click();
await client.fill('form [name=title]', `Coffee study ${RUN}`);
await client.fill('form [name=details]', 'People who drink coffee every day, 18 to 45.');
await button('Send to the team', client).click();
await client.getByText('Choose at least one country').waitFor();
await button('Add a country', client).click();
await client.getByRole('dialog', { name: 'Add a country' }).getByText('India', { exact: true }).first().click();
await client.keyboard.press('Escape');
await client.fill('form [name=completes]', '500');
await client.fill('form [name=minutes]', '12');
await shot('10-ask-for-a-price', client);
await button('Send to the team', client).click();
const mine = client.getByTestId('price').filter({ hasText: RUN });
await mine.getByText('With the team').waitFor();
check('a client asks for a price', true);
await page.goto(`${BASE}/console/prices?show=asked`);
const request = page.getByTestId('price-request').filter({ hasText: RUN });
await request.getByRole('button', { name: 'Send a price' }).click();
await page.fill('form [name=price]', '125000');
await page.fill('form [name=note]', 'Includes the panel and quality checks. Tax is extra.');
await shot('11-send-a-price');
await button('Send the price').click();
await toast('Price sent to Farid Free');
await client.reload();
await mine.getByText('₹1,25,000').waitFor();
await settle(client);
await shot('12-the-price', client);
await audit('prices in the app', client);
await mine.getByRole('button', { name: 'Confirm the launch' }).click();
await dialog(client).getByText('₹1,25,000').waitFor();
await dialog(client).getByRole('button', { name: 'Confirm the launch' }).click();
await mine.getByText('Launch confirmed').waitFor();
await page.goto(`${BASE}/console/prices?show=confirmed`);
await request.getByRole('button', { name: 'The project is launched' }).click();
await toast('Marked as launched');
await client.reload();
await mine.getByText('Launched', { exact: true }).waitFor();
check('the team sends the price, the client confirms, the team launches', true);
await client.goto(`${BASE}/account`);
await client.getByText(`farid-${RUN}@example.com`).first().waitFor();
await settle(client);
await audit('your account', client);

// Plans, prepared while subscriptions are off
await page.goto(`${BASE}/console/plans`);
await button('New plan').first().click();
await page.fill('form [name=name]', `Starter ${RUN}`);
await page.fill('form [name=description]', 'For a first team.');
await page.fill('form [name=monthlyPrice]', '4999');
await page.fill('form [name=yearlyPrice]', '49990');
await page.fill('form [name=userLimit]', '2');
await page.fill('form [name=trialDays]', '14');
await dialog().getByText('Copilot', { exact: true }).click();
await shot('03-plan-form');
await button('Save').click();
const plan = page.getByTestId('plan').filter({ hasText: RUN });
await plan.waitFor();
check('a plan is made', /4,999/.test(await plan.innerText()));
await plan.getByRole('button', { name: 'Archive' }).click();
await plan.getByText('Archived', { exact: true }).waitFor();
await plan.getByRole('button', { name: 'Use again' }).click();
await plan.getByRole('button', { name: 'Archive' }).waitFor();
await plan.getByRole('button', { name: 'Change' }).click();
await page.fill('form [name=description]', 'For a first team, with a trial.');
await button('Save').click();
await plan.getByText('with a trial').waitFor();
check('a plan is archived, used again and changed', true);

const onSite = () => fetch(`${BASE}/api/v1/site/plans`).then((r) => r.json());
check('prepared plans are on no website yet', (await onSite()).plans.length === 0);
await page.getByTestId('subscriptions-off').waitFor();
await settle(page);
await shot('03b-plans-prepared');
await page.goto(`${BASE}/console/settings`);
await page.locator('label[for=subscriptions-on]').click();
await page.locator('form').nth(1).locator('button[type=submit]').click();
await toast('Saved');
await page.getByText('Free trial', { exact: true }).waitFor();
check('subscriptions are switched on, and the free trial appears', true);

// A workspace, with a one-time link for its first admin
await page.goto(`${BASE}/console/workspaces`);
await button('New workspace').click();
await dialog().getByLabel('Company').fill(`Acme ${RUN}`);
await page.fill('form [name=adminName]', 'Asha Admin');
await page.fill('form [name=adminEmail]', `asha-${RUN}@example.com`);
await page.selectOption('form [name=planId]', { label: `Starter ${RUN}, starts with 14 trial days` });
await shot('04-new-workspace');
await button('Create').click();
const made = dialog().getByLabel('One-time link');
await made.waitFor();
const link = await made.inputValue();
check('a new workspace gives a one-time link', /#.{40,}/.test(link));
await dialog()
  .getByRole('button', { name: /^(Done|Close)$/ })
  .first()
  .click();
await page.waitForURL(/\/console\/workspaces\/[0-9a-f-]{36}/);
const workspace = page.url();

// Its admin comes in and sees the plan
const member = await firstAdmin(link, `asha-${RUN}@example.com`);
check('the first admin of the new workspace signs in with it', true);
await member.goto(`${BASE}/help?view=team`);
await skipTour(member);
await button('Write to the team', member).first().click();
await member.fill('form [name=subject]', 'We need a third person');
await member.fill('form [name=message]', 'Can you raise our limit, please?');
await button('Send', member).click();
await member.getByText('We need a third person').waitFor();
await settle(member);
await shot('05-app-team-support', member);
await audit('team support in the app', member);
check('a workspace admin writes to the team', true);

// The ticket
await page.goto(`${BASE}/console/tickets`);
await page.getByText('We need a third person').first().click();
const ticket = page.getByTestId('ticket-open');
await ticket.waitFor();
await ticket.getByLabel('Priority').selectOption('high');
await toast('Saved');
await ticket.getByLabel('Who works on it').selectOption({ index: 1 });
await page.waitForTimeout(500);
await ticket.getByText('Only the team sees it').click();
await page.fill('#t-reply', 'Checked: they pay by invoice.');
await button('Keep the note').click();
await ticket.getByText('note for the team').waitFor();
await ticket.getByText('Only the team sees it').click();
await page.fill('#t-reply', 'Of course. It is done.');
await button('Send the answer').click();
await ticket.getByText('Of course. It is done.').waitFor();
await settle(page);
await shot('06-tickets');
await audit('tickets');
await member.reload();
await member.getByText('We need a third person').click();
await member.getByText('Of course. It is done.').waitFor();
check(
  'the answer reaches the workspace, the note does not',
  (await member.getByText('they pay by invoice').count()) === 0,
);
await member.fill('#team-reply', 'Thank you!');
await button('Send', member).click();
await member.getByText('Thank you!').waitFor();
await button('Close the ticket', member).click();
await member.getByText('Closed', { exact: true }).first().waitFor();
check('the workspace answers and closes it', true);

// Plan and limits of the workspace
await page.goto(workspace);
await page.getByLabel('Limit of people').fill('5');
await settle(page);
await shot('07-workspace');
await audit('workspace');
await button('See what changes').click();
await dialog().waitFor();
await shot('08-what-changes');
await dialog().locator('.btn-primary').click();
await page.getByText('of 5 allowed').waitFor();
check('the limit of a workspace changes after showing what it does', true);
await button('Rename').click();
await dialog().locator('[name=name]').fill(`Acme Research ${RUN}`);
await dialog().locator('button[type=submit]').click();
await page.getByRole('heading', { name: `Acme Research ${RUN}` }).waitFor();
check('a workspace is renamed', true);
await button('Suspend').click();
await dialog().locator('textarea, input').first().fill('Test of the switch');
await dialog().getByRole('button', { name: 'Suspend' }).click();
await button('Reinstate').waitFor();
await member.goto(`${BASE}/help`);
await member.waitForURL(/\/login/);
check('a suspended workspace is signed out', true);
await button('Reinstate').click();
await dialog().locator('textarea, input').first().fill('Test is over');
await dialog().getByRole('button', { name: 'Reinstate' }).click();
await button('Suspend').waitFor();
await page.getByRole('tab', { name: /People/ }).click();
await page.getByText(`asha-${RUN}@example.com`).first().waitFor();
await page.getByRole('tab', { name: 'History' }).click();
await page.getByText('Details', { exact: true }).nth(1).click();
await page.getByText('Test of the switch').first().waitFor();
check('its people and its history with the reasons are shown', true);

// People
await page.goto(`${BASE}/console/people`);
await page.getByRole('searchbox').or(page.locator('main input')).first().fill(`asha-${RUN}`);
const disable = page.getByRole('button', { name: /^Disable / }).first();
await page.waitForTimeout(900);
await disable.click();
await dialog().locator('textarea, input').first().fill('Left the company');
await dialog().getByRole('button', { name: 'Disable' }).click();
await page
  .getByRole('button', { name: /^Enable / })
  .first()
  .click();
await dialog().locator('textarea, input').first().fill('Is back');
await dialog().getByRole('button', { name: 'Enable' }).click();
await page
  .getByRole('button', { name: /^Disable / })
  .first()
  .waitFor();
await page
  .getByRole('button', { name: /^Password link for / })
  .first()
  .click();
await dialog().waitFor();
if (await dialog().locator('textarea').count()) {
  await dialog().locator('textarea').fill('Forgot it');
  await dialog().locator('button[type=submit]').click();
}
await dialog().getByLabel('One-time link').waitFor();
check('a person is disabled, enabled and gets a password link', true);

// Features, for everybody
await page.goto(`${BASE}/console/features`);
const reports = page.getByTestId('feature').filter({ has: page.locator('#reports') });
await reports.locator('label[for=reports], #reports').first().click();
await button('Switch off').click();
await reports.getByText('Off', { exact: true }).waitFor();
await reports.locator('label[for=reports], #reports').first().click();
await reports.getByText('On', { exact: true }).waitFor();
check('a feature goes off and on for everybody', true);

// A second admin
await page.goto(`${BASE}/console/admins`);
await button('New admin').click();
await page.fill('form [name=name]', `Vik ${RUN}`);
await page.fill('form [name=email]', `vik-${RUN}@example.com`);
await page.selectOption('form [name=role]', 'viewer');
await button('Add').click();
const invite = await dialog().getByLabel('One-time link').inputValue();
await dialog()
  .getByRole('button', { name: /^(Done|Close)$/ })
  .first()
  .click();
const viewer = await open();
await viewer.goto(invite.replace(/^https?:\/\/[^/]+/, BASE));
await viewer.fill('#password', CONSOLE_PASSWORD);
await viewer.fill('#again', CONSOLE_PASSWORD);
await viewer.click('button[type=submit]');
await viewer.getByText('Your password is set').waitFor();
await signIn(viewer, `vik-${RUN}@example.com`, CONSOLE_PASSWORD);
await viewer.click('button[type=submit]');
await viewer.getByTestId('console-numbers').waitFor();
await viewer.goto(`${BASE}/console/workspaces`);
await viewer.getByTestId('workspace-row').first().waitFor();
check(
  'a viewer looks but has no buttons to change',
  (await button('New workspace', viewer).count()) === 0 &&
    (await viewer.getByRole('link', { name: 'Settings', exact: true }).count()) === 0,
);
await page.reload();
await page.getByLabel(`Role of Vik ${RUN}`).selectOption('support');
await toast('Role changed');
await page.getByRole('button', { name: `New link for Vik ${RUN}` }).click();
await button('They lost the phone too').click();
await dialog().getByLabel('One-time link').waitFor();
await dialog()
  .getByRole('button', { name: /^(Done|Close)$/ })
  .first()
  .click();
await page.getByRole('button', { name: `Disable Vik ${RUN}` }).click();
await toast('Disabled and signed out');
await viewer.goto(`${BASE}/console`);
await viewer.waitForURL(/\/console\/login/);
check('role, new link and disabling work, and disabling signs out', true);

// Mail
await page.goto(`${BASE}/console/mail`);
await page.getByLabel('Server', { exact: false }).first().fill('smtp.example.com');
await page.getByLabel('Sender address').fill('hello@example.com');
await page.locator('form').first().locator('button[type=submit]').click();
await toast('Saved. Send a test now.');
await page.getByRole('button', { name: /Send a test/ }).click();
await page.getByRole('status').filter({ hasText: /\w/ }).first().waitFor({ timeout: 40_000 });
check('the mail server is saved, and a test says how it went', true);

// Settings
await page.goto(`${BASE}/console/settings`);
await page.getByLabel('Support address').fill('support@example.com');
await page.getByLabel('When you answer').fill(`Monday to Friday, 9 to 18 IST (${RUN})`);
await page.locator('form').nth(2).locator('button[type=submit]').click();
await toast(/Saved/);
await page.reload();
await page.waitForFunction(() =>
  [...document.querySelectorAll('input')].some((i) => i.value === 'support@example.com'),
);
check('settings are kept', true);
await page.getByLabel('Days', { exact: true }).fill('21');
await page.locator('form').nth(4).locator('button[type=submit]').click();
await toast(/Saved/);
await page.reload();
await page.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === '21'));
check('the free trial is kept', true);

// Every page, on a computer and on a phone
const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await phone.context().addCookies(await page.context().cookies());
const PAGES = 'workspaces people prices plans features tickets enquiries admins mail settings log'.split(' ');
for (const name of ['', ...PAGES]) {
  for (const [p, kind] of [
    [page, 'computer'],
    [phone, 'phone'],
  ]) {
    await p.goto(`${BASE}/console${name && `/${name}`}`);
    await settle(p);
    await shot(`page-${name || 'overview'}-${kind}`, p);
    await audit(`${name || 'overview'}, ${kind}`, p);
  }
}
// Back to free
await page.goto(`${BASE}/console/settings`);
await page.locator('label[for=subscriptions-on]').click();
await page.locator('form').nth(1).locator('button[type=submit]').click();
await toast('Saved');
await page.getByText('Free trial', { exact: true }).waitFor({ state: 'detached' });
await page.goto(`${BASE}/console/workspaces`);
await page.getByTestId('workspace-row').first().waitFor();
check('switched off again, plans are out of sight', (await page.getByText(`Starter ${RUN}`).count()) === 0);

await phone.getByRole('button', { name: 'Open the menu' }).click();
await phone.getByRole('dialog').getByRole('link', { name: 'Plans' }).click();
await phone.waitForURL(/\/console\/plans/);
check('the menu on a phone opens and leads on', true);

await button('Sign out of the Console').click();
await page.waitForURL(/\/console\/login/);
await page.goto(`${BASE}/console`);
await page.waitForURL(/\/console\/login/);
check('signing out ends it', true);
check('no errors in the browser', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
console.log(failed ? `${failed} checks failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
