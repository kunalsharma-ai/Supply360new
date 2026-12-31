import { DEFAULT_LOOK } from '@s360/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccountsService } from '../src/accounts/accounts.service.js';
import { AlertsService } from '../src/alerts/alerts.service.js';
import type { Mail, SmtpConfig } from '../src/alerts/transport.js';
import { PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
const csrf = { 'x-s360-csrf': '1' };
const NEW = 'a-brand-new-password-7';
const mails: { to: string[]; mail: Mail }[] = [];
const post = (path: string, body: object) => h.http.post(`/api/v1${path}`).set(csrf).send(body);
const mailsOut = () => Promise.all(h.app.get(AccountsService).outbox);
const linkIn = (m: Mail, page: string) => m.text.match(new RegExp(`/${page}#(\\S+)`))![1]!;
const ask = (slug: string, email: string, extra = {}) =>
  post('/auth/signup', { tenant: slug, name: 'Asha Rao', email, password: PASSWORD, ...extra });

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'alpha');
  await tenant(h, 'beta');
  h.app.get(AlertsService).transport = {
    email: async (cfg: SmtpConfig, mail: Mail) => void mails.push({ to: cfg.to, mail }),
    webhook: async () => {},
  };
});
afterAll(async () => h?.close());

describe('asking for an account', () => {
  it('lets nobody in until an admin approves it with roles', async () => {
    const email = 'asha@alpha.example.invalid';
    const r = await ask('alpha', email, { phone: '+91 98765 43210', designation: 'Supply lead', country: 'IN' });
    expect(r.status).toBe(202);
    expect((await post('/auth/login', { tenant: 'alpha', email, password: PASSWORD })).body.code).toBe(
      'invalid_credentials',
    );

    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const list = await agent.get('/api/v1/access-requests');
    const req = list.body.items.find((x: { email: string }) => x.email === email);
    expect(req).toMatchObject({ status: 'pending', country: 'IN', emailVerified: false });
    expect(JSON.stringify(list.body)).not.toMatch(/argon2|hash/i);
    expect(
      (await agent.get('/api/v1/notifications')).body.items.some(
        (n: { kind: string }) => n.kind === 'access.requested',
      ),
    ).toBe(true);

    const decide = (b: object) => agent.post(`/api/v1/access-requests/${req.id}/decision`).set(csrf).send(b);
    expect((await decide({ decision: 'approve', roles: ['super_admin'] })).body.code).toBe('role_not_grantable');
    expect((await decide({ decision: 'approve', roles: [] })).status).toBe(400);
    expect((await decide({ decision: 'approve', roles: ['read_only'] })).status).toBe(200);
    expect((await decide({ decision: 'approve', roles: ['read_only'] })).body.code).toBe('already_decided');
    const { agent: asha } = await signIn(h, 'alpha', email);
    expect((await asha.get('/api/v1/auth/me')).body.roles).toEqual(['read_only']);
    expect((await asha.get('/api/v1/access-requests')).status).toBe(403);
  });

  it('answers the same for an unknown workspace, a taken address and a second request, and never swaps the password', async () => {
    const answers = [
      await ask('nowhere', 'x@alpha.example.invalid'),
      await ask('alpha', 'admin@alpha.example.invalid'),
      await ask('alpha', 'twice@alpha.example.invalid'),
      await ask('alpha', 'twice@alpha.example.invalid', { password: NEW }),
    ];
    for (const a of answers) expect([a.status, a.body]).toEqual([202, { status: 'received' }]);
    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const items = (await agent.get('/api/v1/access-requests')).body.items as { id: string; email: string }[];
    expect(items.some((i) => i.email === 'admin@alpha.example.invalid')).toBe(false);
    const twice = items.filter((i) => i.email === 'twice@alpha.example.invalid');
    expect(twice).toHaveLength(1);
    await agent
      .post(`/api/v1/access-requests/${twice[0]!.id}/decision`)
      .set(csrf)
      .send({ decision: 'approve', roles: ['read_only'] });
    expect(
      (await post('/auth/login', { tenant: 'alpha', email: 'twice@alpha.example.invalid', password: NEW })).status,
    ).toBe(401);
    expect(
      (await post('/auth/login', { tenant: 'alpha', email: 'twice@alpha.example.invalid', password: PASSWORD })).status,
    ).toBe(200);
  });

  it('refuses a weak password and a wrong phone number, and can be switched off', async () => {
    expect((await ask('beta', 'w@beta.example.invalid', { password: 'short1' })).status).toBe(400);
    expect((await ask('beta', 'w@beta.example.invalid', { phone: 'call me' })).status).toBe(400);
    const { agent } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    const s = (await agent.get('/api/v1/settings/tenant')).body.value;
    expect(s.signups).toBe(true);
    await agent
      .put('/api/v1/settings/tenant')
      .set(csrf)
      .send({ ...s, signups: false });
    expect((await ask('beta', 'late@beta.example.invalid')).status).toBe(202);
    expect((await agent.get('/api/v1/access-requests')).body.items).toHaveLength(0);
    await agent
      .put('/api/v1/settings/tenant')
      .set(csrf)
      .send({ ...s, signups: true });
  });

  it('a declined request keeps no password and can be made again', async () => {
    const email = 'no@beta.example.invalid';
    await ask('beta', email);
    const { agent } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    const [req] = (await agent.get('/api/v1/access-requests')).body.items;
    expect(
      (
        await agent
          .post(`/api/v1/access-requests/${req.id}/decision`)
          .set(csrf)
          .send({ decision: 'decline', reason: 'Not with us' })
      ).status,
    ).toBe(200);
    expect((await post('/auth/login', { tenant: 'beta', email, password: PASSWORD })).status).toBe(401);
    await ask('beta', email);
    expect((await agent.get('/api/v1/access-requests')).body.items).toHaveLength(2);
  });
});

describe('a forgotten password', () => {
  it('without a mail server the admins are told, and hand over a link that works once', async () => {
    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const { agent: asha } = await signIn(h, 'alpha', 'asha@alpha.example.invalid');
    for (const email of ['asha@alpha.example.invalid', 'ghost@alpha.example.invalid', 'asha@alpha.example.invalid']) {
      const r = await post('/auth/forgot', { tenant: 'alpha', email });
      expect([r.status, r.body]).toEqual([202, { status: 'received' }]);
      await mailsOut();
    }
    expect(mails).toHaveLength(0);
    const told = (await agent.get('/api/v1/notifications')).body.items.filter(
      (n: { kind: string }) => n.kind === 'access.password',
    );
    expect(told).toHaveLength(1);

    const me = (await asha.get('/api/v1/auth/me')).body.user.id;
    expect((await asha.post(`/api/v1/users/${me}/password-link`).set(csrf)).status).toBe(403);
    const link = await agent.post(`/api/v1/users/${me}/password-link`).set(csrf);
    expect(link.status).toBe(201);
    const token = link.body.url.split('#')[1];
    expect((await post('/auth/reset', { token, password: 'weak' })).status).toBe(400);
    expect((await post('/auth/reset', { token: `${token}x`, password: NEW })).body.code).toBe('link_invalid');
    expect((await post('/auth/reset', { token, password: NEW })).status).toBe(204);
    expect((await post('/auth/reset', { token, password: NEW })).body.code).toBe('link_invalid');
    // Signed out everywhere, the old password is gone, and the authenticator is still asked for.
    expect((await asha.get('/api/v1/auth/me')).status).toBe(401);
    expect(
      (await post('/auth/login', { tenant: 'alpha', email: 'asha@alpha.example.invalid', password: PASSWORD })).status,
    ).toBe(401);
    expect(
      (await post('/auth/login', { tenant: 'alpha', email: 'asha@alpha.example.invalid', password: NEW })).body,
    ).toEqual({ stage: 'mfa_challenge' });
  });

  it('with a mail server the link goes to the person, at most three an hour, and requests confirm their address', async () => {
    const { agent } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    const { settings } = (await agent.get('/api/v1/alerts')).body;
    const { hasSmtpPassword: _p, hasWebhook: _w, lastDigestOn: _d, updatedAt: _u, ...rest } = settings;
    const saved = await agent
      .put('/api/v1/alerts')
      .set(csrf)
      .send({
        ...rest,
        emailEnabled: true,
        smtpHost: 'smtp.example.com',
        fromAddress: 's360@example.com',
        recipients: ['ops@example.com'],
      });
    expect(saved.status).toBe(200);
    for (let i = 0; i < 5; i++) {
      await post('/auth/forgot', { tenant: 'beta', email: 'admin@beta.example.invalid' });
      await mailsOut();
    }
    expect(mails).toHaveLength(3);
    expect(mails[0]!.to).toEqual(['admin@beta.example.invalid']);
    // Using one link ends the others.
    expect((await post('/auth/reset', { token: linkIn(mails[0]!.mail, 'reset'), password: NEW })).status).toBe(204);
    expect((await post('/auth/reset', { token: linkIn(mails[1]!.mail, 'reset'), password: NEW })).status).toBe(400);

    mails.length = 0;
    await ask('beta', 'mailed@beta.example.invalid');
    await mailsOut();
    const token = linkIn(mails[0]!.mail, 'verify');
    expect((await post('/auth/verify', { token })).status).toBe(204);
    expect((await post('/auth/verify', { token })).status).toBe(400);
    // A link of one workspace cannot be read as another's.
    expect((await post('/auth/verify', { token: 'A'.repeat(60) })).status).toBe(400);
  });
});

describe('how it looks, and asking for help', () => {
  it('keeps a look per person and refuses made-up values', async () => {
    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const me = (await agent.get('/api/v1/auth/me')).body;
    expect([me.look, me.defaultTheme]).toEqual([null, 'royal']);
    const look = { ...DEFAULT_LOOK, theme: 'sunset', mode: 'dark', accent: '#ff7700' };
    expect((await agent.put('/api/v1/auth/me/look').set(csrf).send(look)).status).toBe(204);
    expect((await agent.get('/api/v1/auth/me')).body.look).toEqual(look);
    expect(
      (
        await agent
          .put('/api/v1/auth/me/look')
          .set(csrf)
          .send({ ...look, accent: 'red;}' })
      ).status,
    ).toBe(400);
  });

  it('reads a theme name of an earlier version', async () => {
    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const { value } = (await agent.get('/api/v1/settings/tenant')).body;
    const r = await agent
      .put('/api/v1/settings/tenant')
      .set(csrf)
      .send({ ...value, defaultTheme: 'adventure' });
    expect(r.body.value.defaultTheme).toBe('ocean');
  });

  it('a request is seen by its author and the admins only, and both can write', async () => {
    const { agent: admin } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    for (const n of ['one', 'two'])
      await admin
        .post('/api/v1/users')
        .set(csrf)
        .send({ email: `${n}@alpha.example.invalid`, name: `Person ${n}`, roles: ['read_only'], password: PASSWORD });
    const { agent: one } = await signIn(h, 'alpha', 'one@alpha.example.invalid');
    const { agent: two } = await signIn(h, 'alpha', 'two@alpha.example.invalid');
    const { id } = (
      await one
        .post('/api/v1/support')
        .set(csrf)
        .send({ topic: 'question', subject: 'Where are reports?', message: 'I cannot find the reports.' })
    ).body;
    expect((await two.get('/api/v1/support')).body.items).toHaveLength(0);
    expect((await two.post(`/api/v1/support/${id}/messages`).set(csrf).send({ message: 'hi' })).status).toBe(404);
    expect(
      (await admin.post(`/api/v1/support/${id}/messages`).set(csrf).send({ message: 'In the menu, under Reports.' }))
        .status,
    ).toBe(201);
    const mine = (await one.get('/api/v1/support')).body;
    expect(mine.canAnswer).toBe(false);
    expect(mine.items[0]).toMatchObject({ status: 'answered', mine: true });
    expect(mine.items[0].messages.map((m: { fromSupport: boolean }) => m.fromSupport)).toEqual([false, true]);
    expect((await one.get('/api/v1/notifications')).body.items[0].kind).toBe('support.answered');
    await one.post(`/api/v1/support/${id}/status`).set(csrf).send({ status: 'closed' });
    expect((await admin.get('/api/v1/support')).body.items[0].status).toBe('closed');
  });

  it('gives fourteen days for the chart, zeros included', async () => {
    const { agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid');
    const r = await agent.get('/api/v1/fieldwork/trend');
    expect(r.body.days).toHaveLength(14);
    expect(r.body.days[13]).toMatchObject({ invited: 0, started: 0, completes: 0 });
  });
});
