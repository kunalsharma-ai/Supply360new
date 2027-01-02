import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { EMPTY_SUBSCRIPTION, PlansStatus, PublicPlans, type MailSettings } from '@s360/contracts';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertSendError, type Mail, type SmtpConfig } from '../src/alerts/transport.js';
import { AuthService } from '../src/auth/auth.service.js';
import { AccountsService } from '../src/accounts/accounts.service.js';
import { ConsoleCatalogue } from '../src/console/console.catalogue.js';
import { ConsoleMail } from '../src/console/console.mail.js';
import { signRequest } from '../src/master/signing.js';
import { codeFor, PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const keyLine = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const SECRET = 'mail-secret-4711';
const OWNER = 'owner@samp360.example.invalid';
/** What only the websites show of a plan. */
const website = { priceText: '', points: [], public: true, highlighted: false };
type Agent = ReturnType<typeof request.agent>;

describe('console', () => {
  let h: Harness;
  let db: pg.Client;
  let owner: Agent;
  let mail: ConsoleMail;
  const sent: { cfg: SmtpConfig; mail: Mail }[] = [];
  let refuse: string | null = null;
  const logged: string[] = [];
  const write = process.stderr.write.bind(process.stderr);

  const call = (a: Agent, method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) => {
    const r = a[method](`/api/v1/console${path}`).set('x-s360-csrf', '1');
    return body ? r.send(body) : r;
  };
  const admin = async (email: string, role: string) => {
    await db.query('insert into console_admins (email, name, role, password_hash) values ($1, $2, $3, $4)', [
      email,
      email.split('@')[0],
      role,
      await AuthService.hashPassword(PASSWORD),
    ]);
  };
  const enter = async (email: string, password = PASSWORD) => {
    const a = request.agent(h.app.getHttpServer());
    const l = await call(a, 'post', '/auth/login', { email, password });
    expect(l.status, JSON.stringify(l.body)).toBe(200);
    expect((await call(a, 'get', '/workspaces')).status).toBe(401);
    expect((await call(a, 'post', '/auth/code', { code: codeFor(l.body.otpauthUri) })).status).toBe(200);
    return a;
  };
  const workspace = (slug: string, more: object = {}) => ({
    name: `Company ${slug}`,
    slug,
    adminName: 'First Admin',
    adminEmail: `first@${slug}.example.invalid`,
    planId: null,
    ...more,
  });
  const settings = (more: Partial<MailSettings> = {}): MailSettings => ({
    host: 'smtp.example.com',
    port: 587,
    security: 'starttls',
    username: 'mailer',
    password: SECRET,
    fromName: 'Samp360 DIY',
    fromEmail: 'hello@example.com',
    replyTo: null,
    automatic: { 'client.invitation': true },
    ...more,
  });
  const saveMail = async (s: MailSettings, baseVersion?: string) =>
    (
      await call(owner, 'put', '/mail', {
        baseVersion: baseVersion ?? (await call(owner, 'get', '/mail')).body.version,
        settings: s,
      })
    ).body;
  const subscriptions = async (on: boolean) => {
    const r = await call(owner, 'put', '/settings/subscriptions', { on, defaultPlanId: null, endingSoonDays: 14 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  };
  const ofKind = (to: string) => sent.filter((s) => s.cfg.to[0] === to);
  const master = (
    method: 'get' | 'post',
    path: string,
    scope: string,
    body?: object,
    over: { app?: string; sign?: string } = {},
  ) => {
    const text = body ? JSON.stringify(body) : '';
    const url = `/api/v1/master/v1${path}`;
    const token = signRequest({
      privateKey,
      keyId: 'k_test',
      app: over.app ?? 'samp360-diy',
      actor: { id: 'm1', name: 'Mia Master' },
      scope,
      method,
      path: over.sign ?? url,
      body: text,
    });
    const r = h.http[method](url).set('authorization', `Bearer ${token}`);
    return body ? r.set('content-type', 'application/json').send(text) : r;
  };

  beforeAll(async () => {
    h = await startHarness({ MASTER_CONSOLE_KEYS: `k_test=${keyLine}` }, true);
    db = new pg.Client({ connectionString: h.adminUrl });
    await db.connect();
    mail = h.app.get(ConsoleMail);
    mail.transport = {
      async email(cfg, m) {
        if (refuse) throw Object.assign(new AlertSendError(`535 ${cfg.password} refused`), { code: refuse });
        sent.push({ cfg, mail: m });
      },
      async webhook() {},
    };
    process.stderr.write = ((s: string | Uint8Array) => {
      logged.push(String(s));
      return write(s);
    }) as typeof process.stderr.write;
    await admin(OWNER, 'owner');
    owner = await enter(OWNER);
  });
  beforeEach(() => {
    refuse = null;
    sent.length = 0;
  });
  afterAll(async () => {
    process.stderr.write = write;
    await db.end();
    await h.close();
  });

  it('does not exist while it is switched off', async () => {
    const off = await startHarness();
    for (const p of ['/console/auth/me', '/console/workspaces', '/master/v1/manifest'])
      expect((await off.http.get(`/api/v1${p}`)).status, p).toBe(404);
    await tenant(off, 'plain');
    const { agent } = await signIn(off, 'plain', 'admin@plain.example.invalid');
    const me = await agent.get('/api/v1/auth/me');
    expect(me.body.featuresOff).toEqual([]);
    expect((await agent.get('/api/v1/team-support')).body).toMatchObject({ open: false, tickets: [] });
    await off.close();
  });

  it('needs its own sign-in, keeps roles apart and locks after wrong passwords', async () => {
    await tenant(h, 'kept-out');
    const { agent } = await signIn(h, 'kept-out', 'admin@kept-out.example.invalid');
    expect((await agent.get('/api/v1/console/workspaces')).status).toBe(401);
    expect((await owner.get('/api/v1/projects')).status).toBe(401);

    await admin('viewer@samp360.example.invalid', 'viewer');
    const viewer = await enter('viewer@samp360.example.invalid');
    expect((await call(viewer, 'get', '/workspaces')).status).toBe(200);
    expect((await call(viewer, 'post', '/workspaces', workspace('nope'))).status).toBe(403);
    expect((await call(viewer, 'get', '/mail')).status).toBe(403);

    await admin('locked@samp360.example.invalid', 'admin');
    const a = request.agent(h.app.getHttpServer());
    const codes = [];
    for (let i = 0; i < 6; i++)
      codes.push(
        (await call(a, 'post', '/auth/login', { email: 'locked@samp360.example.invalid', password: 'wrong' })).status,
      );
    expect(codes).toEqual([401, 401, 401, 401, 423, 423]);
  });

  it('registers admins with a one-time link, and nobody changes their own account', async () => {
    const r = await call(owner, 'post', '/admins', {
      email: 'new@samp360.example.invalid',
      name: 'New',
      role: 'admin',
    });
    expect(r.status).toBe(201);
    expect(r.body.link.mailed).toBe(false);
    const token = r.body.link.url.split('#')[1];
    const anyone = request.agent(h.app.getHttpServer());
    const body = { token, password: 'another-good-password-77' };
    expect((await call(anyone, 'post', '/auth/set-password', body)).status).toBe(204);
    expect((await call(anyone, 'post', '/auth/set-password', body)).status).toBe(400);
    const fresh = await enter('new@samp360.example.invalid', body.password);
    expect((await call(fresh, 'post', '/admins', { email: 'x@y.example', name: 'Xx', role: 'owner' })).status).toBe(
      403,
    );

    const { items } = (await call(owner, 'get', '/admins')).body;
    const id = (e: string) => items.find((i: { email: string }) => i.email === e).id;
    expect((await call(owner, 'patch', `/admins/${id(OWNER)}`, { role: 'viewer' })).status).toBe(403);
    const other = `/admins/${id('new@samp360.example.invalid')}`;
    expect((await call(owner, 'patch', other, { status: 'disabled' })).status).toBe(204);
    expect((await call(fresh, 'get', '/auth/me')).status).toBe(401);

    const sec = { sessionHours: 8, lockAfter: 5, lockMinutes: 15, adminDomains: ['samp360.example.invalid'] };
    expect((await call(owner, 'put', '/settings/security', sec)).status).toBe(200);
    expect((await call(owner, 'post', '/admins', { email: 'x@y.example', name: 'Xx', role: 'admin' })).status).toBe(
      400,
    );
  });

  it('the server command registers a primary admin and lets one in again', async () => {
    const run = (...args: string[]) =>
      execFileSync('node', ['dist/scripts/console-admin.js', ...args], {
        env: { ...process.env, DATABASE_ADMIN_URL: h.adminUrl, S360_CONSOLE_ADMIN_PASSWORD: PASSWORD },
      }).toString();
    expect(run('--email', 'Cli@samp360.example.invalid', '--name', 'From Server')).toMatch(/registered/);
    const a = await enter('cli@samp360.example.invalid');
    expect((await call(a, 'get', '/auth/me')).body.role).toBe('owner');
    expect(run('--email', 'cli@samp360.example.invalid', '--reset-code')).toMatch(/again/);
    expect((await call(a, 'get', '/auth/me')).status).toBe(401);
    await enter('cli@samp360.example.invalid');
  });

  it('creates a workspace whose admin gets in with the link, suspends and reinstates it', async () => {
    const r = await call(owner, 'post', '/workspaces', workspace('fresh'));
    expect(r.status).toBe(201);
    expect(r.body.invitation).toEqual({ status: 'skipped', detail: 'Mail is not set up' });
    expect((await call(owner, 'post', '/workspaces', workspace('fresh'))).status).toBe(409);
    const token = r.body.link.url.split('#')[1];
    const reset = await h.http.post('/api/v1/auth/reset').set('x-s360-csrf', '1').send({ token, password: PASSWORD });
    expect(reset.status, JSON.stringify(reset.body)).toBeLessThan(300);
    const { agent } = await signIn(h, 'fresh', 'first@fresh.example.invalid');
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);

    const id = r.body.id;
    expect((await call(owner, 'post', `/workspaces/${id}/status`, { status: 'suspended' })).status).toBe(400);
    const why = { status: 'suspended', reason: 'Not paid' };
    expect((await call(owner, 'post', `/workspaces/${id}/status`, why)).status).toBe(204);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    await call(owner, 'post', `/workspaces/${id}/status`, { status: 'active', reason: 'Paid now' });
    const log = await db.query('select actor_email, action from audit_logs where tenant_id = $1 and actor_email = $2', [
      id,
      'Samp360 DIY team',
    ]);
    expect(log.rows.map((x) => x.action)).toEqual(
      expect.arrayContaining(['tenant.provisioned', 'tenant.suspended', 'tenant.reinstated']),
    );
    const d = (await call(owner, 'get', `/workspaces/${id}`)).body;
    expect(d.history.map((e: { action: string }) => e.action)).toContain('workspace.suspended');
    expect(JSON.stringify(d)).not.toContain('argon2');
  });

  it('plans switch features and limit people, and everything is on without one', async () => {
    const t = await tenant(h, 'planned');
    const { agent } = await signIn(h, 'planned', 'admin@planned.example.invalid');
    const off = async () => (await agent.get('/api/v1/auth/me')).body.featuresOff;
    const add = (n: number) =>
      agent
        .post('/api/v1/users')
        .set('x-s360-csrf', '1')
        .send({
          email: `p${n}@planned.example.invalid`,
          name: `Person ${n}`,
          roles: ['tenant_admin'],
          password: PASSWORD,
        });
    expect(await off()).toEqual([]);
    expect((await add(1)).status).toBe(201);

    const plan = {
      name: 'Small',
      description: '',
      currency: 'EUR',
      monthlyPrice: 49.5,
      yearlyPrice: null,
      userLimit: 2,
      trialDays: 0,
      features: ['reports'],
      ...website,
    };
    const p = await call(owner, 'post', '/plans', plan);
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect((await call(owner, 'post', '/plans', plan)).status).toBe(409);
    const sub = { ...EMPTY_SUBSCRIPTION, planId: p.body.id };
    const path = `/workspaces/${t.tenantId}/subscription`;
    expect((await call(owner, 'put', path, sub)).body.code).toBe('subscriptions_off');
    await subscriptions(true);
    const seen = await call(owner, 'post', `${path}/preview`, sub);
    expect(JSON.stringify(seen.body)).toContain('loses: Copilot');
    expect(await off()).toEqual([]);
    expect((await call(owner, 'put', path, sub)).status).toBe(204);
    expect(await off()).toEqual(['copilot', 'sample_requests', 'member_questions', 'sampintel']);
    const denied = await agent.get('/api/v1/sample-requests');
    expect([denied.status, denied.body.code ?? denied.body.type]).toEqual([
      403,
      expect.stringContaining('feature_off'),
    ]);
    const full = await add(2);
    expect(full.status).toBe(409);

    await call(owner, 'put', path, { ...sub, userLimit: 5, featuresOn: ['copilot'] });
    expect(await off()).not.toContain('copilot');
    expect((await add(2)).status).toBe(201);
    await call(owner, 'put', '/features/reports', { on: false });
    expect(await off()).toContain('reports');
    await call(owner, 'put', '/features/reports', { on: true });
    expect(await off()).not.toContain('reports');
    expect((await call(owner, 'post', `/plans/${p.body.id}/status`, { status: 'archived' })).status).toBe(204);
    expect((await call(owner, 'post', '/workspaces', workspace('late', { planId: p.body.id }))).status).toBe(400);

    // Switched off, nothing of it counts or shows any more, and switched on again it is as it was.
    await call(owner, 'put', path, { ...sub, userLimit: 1 });
    expect((await add(3)).status).toBe(409);
    await subscriptions(false);
    expect(await off()).toEqual([]);
    expect((await add(3)).status).toBe(201);
    expect((await call(owner, 'get', '/auth/me')).body.subscriptions).toBe(false);
    expect((await call(owner, 'get', `/workspaces/${t.tenantId}`)).body).toMatchObject({
      planId: null,
      planName: null,
      subscription: 'none',
      userLimit: null,
      settings: EMPTY_SUBSCRIPTION,
    });
    await subscriptions(true);
    expect(await off()).toHaveLength(4);
    expect((await call(owner, 'get', `/workspaces/${t.tenantId}`)).body).toMatchObject({ userLimit: 1 });
    await subscriptions(false);
  });

  it('tickets go both ways, and notes of the team stay with the team', async () => {
    await tenant(h, 'asking');
    await tenant(h, 'curious');
    const a = (await signIn(h, 'asking', 'admin@asking.example.invalid')).agent;
    const b = (await signIn(h, 'curious', 'admin@curious.example.invalid')).agent;
    const post = (x: typeof a, p: string, body?: object) =>
      x.post(`/api/v1/team-support${p}`).set('x-s360-csrf', '1').send(body);
    const made = await post(a, '', {
      category: 'account',
      subject: 'More people',
      message: 'We need room for ten more.',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const t = `/tickets/${made.body.id}`;
    expect((await call(owner, 'post', `${t}/messages`, { message: 'They always ask', internal: true })).status).toBe(
      204,
    );
    expect((await call(owner, 'post', `${t}/messages`, { message: 'Of course', internal: false })).status).toBe(204);
    const mine = (await a.get('/api/v1/team-support')).body;
    expect(mine.tickets[0].messages.map((m: { body: string }) => m.body)).toEqual([
      'We need room for ten more.',
      'Of course',
    ]);
    expect(mine.tickets[0].status).toBe('waiting');
    expect((await b.get('/api/v1/team-support')).body.tickets).toEqual([]);
    expect((await post(b, `/${made.body.id}/messages`, { message: 'hello' })).status).toBe(404);
    expect((await call(owner, 'get', t)).body.messages).toHaveLength(3);
    const helper = (await call(owner, 'get', '/tickets/helpers')).body.items[0];
    await call(owner, 'patch', t, { status: 'resolved', priority: 'high', assignedTo: helper.id });
    expect((await call(owner, 'get', t)).body.ticket).toMatchObject({ status: 'resolved', assignee: helper.name });
    expect((await post(a, `/${made.body.id}/messages`, { message: 'One more thing' })).status).toBe(200);
    expect((await call(owner, 'get', t)).body.ticket).toMatchObject({ status: 'open', resolvedAt: null });
  });

  it('the mail password never comes back and never goes to another server', async () => {
    const first = (await call(owner, 'get', '/mail')).body;
    expect(first).toMatchObject({ version: '0', configured: false, source: 'none' });
    expect((await saveMail(settings(), '0')).outcome).toBe('applied');
    expect((await saveMail(settings({ host: 'other.example.com' }), '0')).outcome).toBe('conflict');
    const { password: _, ...without } = settings();
    const moved = await saveMail({ ...without, host: 'other.example.com' });
    expect(moved).toMatchObject({ outcome: 'refused', fields: { password: expect.any(String) } });
    expect((await saveMail({ ...without, port: 9999 })).fields).toMatchObject({ port: expect.any(String) });
    expect((await saveMail({ ...without, fromName: 'Samp360' })).status).toMatchObject({ hasPassword: true });

    const good = await call(owner, 'post', '/mail/test', { to: 'me@example.com' });
    expect(good.body).toMatchObject({ ok: true, status: { lastTest: { ok: true } } });
    expect(sent[0]!.cfg).toMatchObject({ password: SECRET, secure: false, from: '"Samp360" <hello@example.com>' });
    refuse = 'EAUTH';
    const bad = await call(owner, 'post', '/mail/test', { to: 'me@example.com' });
    expect(bad.body).toMatchObject({ ok: false, message: 'The mail server did not accept the user name or password' });
    expect((await saveMail({ ...without, fromName: 'Same server' })).status.lastTest).not.toBeNull();
    expect((await saveMail(settings({ port: 465, security: 'tls' }))).status.lastTest).toBeNull();

    const answers = [moved, good.body, bad.body, (await call(owner, 'get', '/audit')).body, first];
    expect(JSON.stringify(answers) + logged.join('')).not.toContain(SECRET);
    const kept = await db.query(
      'select value::text || secret_sealed as s from console_settings where secret_sealed is not null',
    );
    expect(kept.rows[0].s).not.toContain(SECRET);
  });

  it('a new client gets exactly one invitation, an existing one none', async () => {
    await saveMail(settings({ automatic: { 'client.invitation': false } }));
    await call(owner, 'post', '/workspaces', workspace('before'));
    await saveMail(settings());
    await mail.settled();
    expect(sent).toEqual([]);

    const r = await call(owner, 'post', '/workspaces', workspace('invited'));
    expect(r.body.invitation.status).toBe('queued');
    await Promise.all([mail.settled(), mail.settled()]);
    await mail.settled();
    const [m, ...more] = ofKind('first@invited.example.invalid');
    expect(more).toEqual([]);
    expect(m!.mail.text).toContain('/reset#');
    expect(m!.mail.text).toContain('Company invited');

    expect((await call(owner, 'post', `/workspaces/${r.body.id}/invite`)).status).toBe(200);
    await mail.settled();
    expect(ofKind('first@invited.example.invalid')).toHaveLength(2);
    const token = sent[1]!.mail.text.match(/\/reset#([\w.-]+)/)![1];
    const reset = await h.http.post('/api/v1/auth/reset').set('x-s360-csrf', '1').send({ token, password: PASSWORD });
    expect(reset.status, JSON.stringify(reset.body)).toBeLessThan(300);
    await signIn(h, 'invited', 'first@invited.example.invalid');
    const again = await call(owner, 'post', `/workspaces/${r.body.id}/invite`);
    expect([again.status, again.body.detail]).toEqual([409, expect.stringContaining('signed in already')]);
  });

  it('a broken mail server never stops a workspace; the mail is tried again, then given up', async () => {
    refuse = 'ECONNECTION';
    const r = await call(owner, 'post', '/workspaces', workspace('unlucky'));
    expect(r.status).toBe(201);
    const state = async () =>
      (await db.query('select status, attempts, detail from console_mails where invitation_for = $1', [r.body.id]))
        .rows[0];
    await mail.settled();
    expect(await state()).toMatchObject({ status: 'queued', attempts: 1 });
    for (let i = 0; i < 4; i++) {
      await db.query('update console_mails set next_at = now() where invitation_for = $1', [r.body.id]);
      await mail.settled();
    }
    expect(await state()).toMatchObject({ status: 'failed', attempts: 5, detail: expect.stringContaining('reached') });
  });

  it('the Master Console reads with a signature only, each scope on its own', async () => {
    expect((await h.http.get('/api/v1/master/v1/manifest')).status).toBe(401);
    expect((await master('get', '/manifest', 'connection', undefined, { app: 'sampcrew' })).status).toBe(401);
    expect((await master('get', '/users', 'users.read', undefined, { sign: '/api/v1/master/v1/plans' })).status).toBe(
      401,
    );
    expect((await master('get', '/users', 'plans.read')).status).toBe(403);
    expect((await master('get', '/nothing', 'users.read')).status).toBe(404);
    const m = (await master('get', '/manifest', 'connection')).body;
    expect(m).toMatchObject({ contract: 1, application: { key: 'samp360-diy', environment: 'test' } });
    const someone = (await call(owner, 'get', '/workspaces')).body.items[0].id;
    expect((await master('get', '/workspace-people', 'users.read')).status).toBe(400);
    for (const r of m.resources) {
      const of = r.parent ? `&parent=${someone}` : '';
      const a = await master('get', `/${r.resource}?limit=2${of}`, r.scope);
      expect(a.status, `${r.resource} ${JSON.stringify(a.body)}`).toBe(200);
      const shown = r.columns.map((c: { key: string }) => c.key).sort();
      for (const i of a.body.items) expect(Object.keys(i.fields), r.resource).toEqual(expect.arrayContaining(shown));
      if (a.body.next)
        expect(
          (await master('get', `/${r.resource}?limit=2${of}&after=${encodeURIComponent(a.body.next)}`, r.scope)).status,
        ).toBe(200);
    }
    const stats = (await master('get', '/stats', 'stats.read')).body;
    expect(stats.clientsTotal).toBe((await call(owner, 'get', '/workspaces')).body.items.length);
    expect((await master('get', '/health', 'connection')).body.checks[0]).toEqual({ name: 'Database', ok: true });

    const url = '/api/v1/master/v1/stats';
    const token = signRequest({
      privateKey,
      keyId: 'k_test',
      app: 'samp360-diy',
      actor: { id: 'm1', name: 'Mia' },
      scope: 'stats.read',
      method: 'GET',
      path: url,
      body: '',
    });
    const twice = () => h.http.get(url).set('authorization', `Bearer ${token}`);
    expect([(await twice()).status, (await twice()).status]).toEqual([200, 401]);
  });

  it('the Master Console sets up mail and creates clients, each command once', async () => {
    const v = (await master('get', '/email', 'email.read')).body.version;
    expect((await master('post', '/email', 'email.read', { baseVersion: v, settings: settings() })).status).toBe(403);
    const wrong = await master('post', '/email', 'email.write', {
      baseVersion: v,
      settings: settings({ host: 'a b' }),
    });
    expect(wrong.body).toMatchObject({ outcome: 'refused', fields: { host: expect.any(String) } });
    const ok = await master('post', '/email', 'email.write', {
      baseVersion: v,
      settings: settings({ fromName: 'Via Master' }),
    });
    expect(ok.body).toMatchObject({ outcome: 'applied', status: { fromName: 'Via Master' } });
    expect((await call(owner, 'get', '/mail')).body.fromName).toBe('Via Master');
    expect((await master('post', '/email/test', 'email.write', { to: 'me@example.com' })).body.ok).toBe(true);

    const cmd = (id: string, mode: string, type: string, more: object) =>
      master('post', '/commands', 'clients.write', {
        id,
        mode,
        type,
        targetId: null,
        params: {},
        baseVersion: null,
        ...more,
      });
    const params = {
      name: 'From Master',
      slug: 'from-master',
      adminName: 'Ada',
      adminEmail: 'ada@from.example.invalid',
    };
    expect((await cmd('cmd-00001', 'preview', 'organisation.create', { params })).body.outcome).toBe('preview');
    expect(
      (await cmd('cmd-00000', 'preview', 'organisation.create', { params: { ...params, slug: 'fresh' } })).body.outcome,
    ).toBe('refused');
    const made = (await cmd('cmd-00001', 'execute', 'organisation.create', { params })).body;
    expect(made).toMatchObject({ outcome: 'applied', client: { name: 'From Master' } });
    expect((await cmd('cmd-00001', 'execute', 'organisation.create', { params })).body).toEqual(made);
    await mail.settled();
    expect(ofKind('ada@from.example.invalid')).toHaveLength(1);

    const target = { targetId: made.client.id };
    const seen = (await cmd('cmd-00002', 'preview', 'organisation.invite', target)).body;
    expect(seen.changes[0].to).toBe('ada@from.example.invalid');
    expect(
      (await cmd('cmd-00002', 'execute', 'organisation.invite', { ...target, baseVersion: 'old' })).body.outcome,
    ).toBe('conflict');
    const go = { ...target, baseVersion: seen.version };
    expect((await cmd('cmd-00002', 'execute', 'organisation.invite', go)).body.outcome).toBe('applied');
    expect((await cmd('cmd-00002', 'execute', 'organisation.invite', go)).body.outcome).toBe('applied');
    await mail.settled();
    expect(ofKind('ada@from.example.invalid')).toHaveLength(2);
    const log = (await call(owner, 'get', '/audit')).body.items;
    expect(log[0]).toMatchObject({ actor: 'Master Console: Mia Master', action: 'workspace.invited_again' });
    expect(
      (await db.query('select 1 from console_audit where actor like $1 and admin_id is not null', ['Master%']))
        .rowCount,
    ).toBe(0);
  });

  it('the Master Console opens the Console already signed in, as a linked admin and no more', async () => {
    const admins = (await master('get', '/admins', 'admins.read')).body.items;
    const mine = admins.find((a: { fields: { email: string } }) => a.fields.email === OWNER).id;
    const ask = async (admin: string) => (await master('post', '/launch', 'console.open', { admin })).body;
    const use = (code: string) => h.http.post('/api/v1/console/auth/open').set('x-s360-csrf', '1').send({ code });
    expect((await master('post', '/launch', 'admins.read', { admin: mine })).status).toBe(403);
    expect(await ask('nobody')).toMatchObject({ outcome: 'refused' });

    const r = await ask(mine);
    const url = new URL(r.url);
    const code = url.hash.slice(1);
    expect([r.outcome, url.pathname, url.search, code.length]).toEqual(['ready', '/console/open', '', 43]);
    const kept = await db.query('select * from console_sessions where launch_hash is not null');
    expect(JSON.stringify(kept.rows)).not.toContain(code);
    const both = await Promise.all([use(code), use(code)]);
    expect(both.map((x) => x.status).sort()).toEqual([204, 401]);
    const cookie = String(both.find((x) => x.status === 204)!.headers['set-cookie']).split(';')[0]!;
    const me = await h.http.get('/api/v1/console/auth/me').set('cookie', cookie);
    expect(me.body).toMatchObject({ email: OWNER, role: 'owner' });

    const late = new URL((await ask(mine)).url).hash.slice(1);
    await db.query("update console_sessions set expires_at = now() - interval '1 second' where stage = 'launch'");
    const answers = [await use(late), await use(code), await use('x')];
    expect(answers.map((x) => [x.status, x.body.code])).toEqual(Array(3).fill([401, 'launch_invalid']));

    // Disabled between asking and using, and then disabled from the start.
    await admin('leaver@console.example.invalid', 'viewer');
    const leaver = (await db.query("select id from console_admins where email = 'leaver@console.example.invalid'"))
      .rows[0].id;
    const early = new URL((await ask(leaver)).url).hash.slice(1);
    await db.query("update console_admins set status = 'disabled' where id = $1", [leaver]);
    expect((await use(early)).status).toBe(401);
    expect(await ask(leaver)).toMatchObject({ outcome: 'refused', message: expect.stringContaining('disabled') });
    const log = await db.query("select actor, target from console_audit where action = 'console.opened_from_master'");
    expect(log.rows).toEqual([{ actor: 'Master Console: Mia Master', target: OWNER }]);
  });

  it('the Master Console prepares plans, and the websites show them only while subscriptions are on', async () => {
    const at = '/plan-catalogue';
    const get = async () => (await master('get', at, 'plans.read')).body;
    const save = async (change: object, baseVersion?: string) =>
      (await master('post', at, 'plans.write', { baseVersion: baseVersion ?? (await get()).version, change })).body;
    const site = async () => {
      (h.app.get(ConsoleCatalogue) as unknown as { kept: null }).kept = null;
      return (await h.http.get('/api/v1/site/plans')).body;
    };
    const first = await get();
    expect(PlansStatus.safeParse(first).error).toBeUndefined();
    expect(first.subscriptions).toEqual({ on: false, canSwitch: true });
    const plan = {
      name: 'Team',
      text: 'For teams',
      prices: [
        { currency: 'INR', every: 'month', amount: 499 },
        { currency: 'INR', every: 'year', amount: 4990.5 },
      ],
      features: ['reports', 'copilot'],
      limits: { users: 5 },
      points: ['Help by e-mail'],
      public: true,
      highlighted: true,
    };
    const added = await save({ kind: 'add', plan });
    expect(added, JSON.stringify(added)).toMatchObject({ outcome: 'applied' });
    const id = added.status.plans.find((p: { name: string }) => p.name === 'Team').id;
    expect(added.status.plans.find((p: { id: string }) => p.id === id)).toMatchObject({ ...plan, active: true });
    expect(await site()).toEqual({ subscriptions: false, per: '', currencies: [], yearlyByMonth: false, plans: [] });
    expect((await save({ kind: 'add', plan: { name: 'Team' } })).fields).toEqual({ name: expect.any(String) });
    expect((await save({ kind: 'add', plan: { name: 'Hidden' } })).outcome).toBe('applied');
    expect((await save({ kind: 'change', id, plan: { text: 'x' } }, 'old')).outcome).toBe('conflict');
    const two = [...plan.prices, { currency: 'USD', every: 'month', amount: 9 }];
    const bad = { prices: two, limits: { seats: 1 }, features: ['nope'] };
    expect(await save({ kind: 'change', id, plan: bad })).toMatchObject({
      outcome: 'refused',
      fields: { prices: expect.any(String), 'limits.seats': expect.any(String), 'features.nope': expect.any(String) },
    });
    expect((await save({ kind: 'change', id, plan: { limits: { users: 0 } } })).fields).toEqual({
      'limits.users': expect.any(String),
    });
    expect((await save({ kind: 'change', id, plan: { name: '' } })).fields).toEqual({ name: expect.any(String) });

    expect((await save({ kind: 'subscriptions', on: true })).status.subscriptions.on).toBe(true);
    expect((await call(owner, 'get', '/settings')).body.subscriptions.on).toBe(true);
    const ids = (await get()).plans.map((p: { id: string }) => p.id);
    const turned = [id, ...ids.filter((x: string) => x !== id)];
    expect((await save({ kind: 'order', ids: [id] })).outcome).toBe('refused');
    await save({ kind: 'order', ids: turned });
    const shown = await site();
    expect(PublicPlans.safeParse(shown).error).toBeUndefined();
    expect(shown.plans[0]).toMatchObject({ key: id, name: 'Team', prices: plan.prices, limits: [{ value: 5 }] });
    expect(JSON.stringify(shown)).not.toMatch(/Hidden|subscribers/);
    await call(owner, 'put', '/features/copilot', { on: false });
    expect(JSON.stringify((await site()).plans)).not.toContain('Copilot');
    await call(owner, 'put', '/features/copilot', { on: true });
    await save({ kind: 'change', id, plan: { active: false } });
    expect((await site()).plans.some((p: { key: string }) => p.key === id)).toBe(false);
    await save({ kind: 'subscriptions', on: false });
    expect((await site()).plans).toEqual([]);
    expect((await get()).plans).toHaveLength(ids.length);
    const log = await db.query("select actor, action from console_audit where action = 'plan.order_changed'");
    expect(log.rows).toEqual([{ actor: 'Master Console: Mia Master', action: 'plan.order_changed' }]);
  });

  it('a client asks for a price, the team answers, and only the client can confirm the launch', async () => {
    await saveMail(settings({ automatic: { 'price.answer': true, 'price.news': true } }));
    await call(owner, 'put', '/settings/support', {
      ticketsOpen: true,
      email: 'help@samp360.example.invalid',
      hours: '',
    });
    const t = await tenant(h, 'asks');
    await tenant(h, 'others');
    const { agent } = await signIn(h, 'asks', 'admin@asks.example.invalid');
    const { agent: stranger } = await signIn(h, 'others', 'admin@others.example.invalid');
    const send = (a: Agent, path: string, body: object) =>
      a.post(`/api/v1/prices${path}`).set('x-s360-csrf', '1').send(body);
    const ask = {
      title: 'Coffee drinkers',
      details: 'People who drink coffee every day',
      countries: ['IN', 'DE', 'IN'],
      completes: 500,
      minutes: 12,
      neededBy: null,
    };
    expect((await send(agent, '', { ...ask, completes: 0 })).status).toBe(400);
    const made = await send(agent, '', ask);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const { id } = made.body;
    const mine = async () => (await agent.get('/api/v1/prices')).body.items[0];
    expect(await mine()).toMatchObject({ status: 'asked', price: null, countries: ['IN', 'DE'] });
    expect((await stranger.get('/api/v1/prices')).body.items).toEqual([]);
    expect((await send(stranger, `/${id}/decision`, { decision: 'withdraw', note: '' })).status).toBe(404);
    const confirm = (price: number) => ({ decision: 'confirm', price, currency: 'INR', note: 'Go' });
    expect((await send(agent, `/${id}/decision`, confirm(1))).body.code).toBe('already_decided');
    expect((await call(owner, 'get', '/overview')).body.prices).toEqual({ asked: 1, confirmed: 0 });

    const answer = { price: 120000.5, currency: 'INR', validUntil: null, note: 'All included' };
    expect((await call(owner, 'post', `/prices/${id}/launched`)).status).toBe(409);
    expect((await call(owner, 'post', `/prices/${id}/answer`, { ...answer, price: 0 })).status).toBe(400);
    expect((await call(owner, 'post', `/prices/${id}/answer`, answer)).status).toBe(204);
    await mail.settled();
    expect(ofKind('admin@asks.example.invalid')).toHaveLength(1);
    expect(ofKind('admin@asks.example.invalid')[0]!.mail.text).toContain('1,20,000.50');
    expect(ofKind('help@samp360.example.invalid')).toHaveLength(1);
    const [seen] = (await master('get', '/prices?q=Coffee', 'prices.read')).body.items;
    expect(seen).toMatchObject({
      fields: { price: 120000.5, status: 'Price sent' },
      commands: ['price.answer', 'price.refuse'],
    });
    const command = (type: string, params: object, mode = 'execute', baseVersion: string | null = null) =>
      master('post', '/commands', 'prices.write', {
        id: `price-${type}-${mode}`,
        mode,
        type,
        targetId: id,
        params,
        baseVersion,
      });
    const params = { price: 99000, currency: 'inr', validUntil: '2999-01-31' };
    const preview = (await command('price.answer', params, 'preview')).body;
    expect(preview.changes).toContainEqual({ field: 'price', label: 'Price', from: 120000.5, to: 99000 });
    expect((await mine()).price).toBe(120000.5);
    expect((await command('price.answer', params, 'execute', preview.version)).body.outcome).toBe('applied');
    expect((await send(agent, `/${id}/decision`, confirm(120000.5))).body.code).toBe('price_changed');
    await db.query("update price_requests set valid_until = '2020-01-01' where id = $1", [id]);
    expect((await send(agent, `/${id}/decision`, confirm(99000))).body.code).toBe('price_over');
    await db.query('update price_requests set valid_until = null where id = $1', [id]);
    expect((await send(agent, `/${id}/decision`, confirm(99000))).body).toEqual({ status: 'confirmed' });
    expect((await call(owner, 'post', `/prices/${id}/answer`, answer)).status).toBe(409);
    const page = (await master('get', `/prices/${id}`, 'prices.read')).body;
    expect(page.row.commands).toEqual(['price.launched']);
    expect((await command('price.launched', {}, 'execute', page.row.version)).body.outcome).toBe('applied');
    expect(await mine()).toMatchObject({ status: 'launched', decidedBy: 'Admin asks' });
    const log = await db.query('select action from audit_logs where tenant_id = $1 and action like $2 order by id', [
      t.tenantId,
      'price.%',
    ]);
    expect(log.rows.map((r) => r.action)).toEqual([
      'price.asked',
      'price.sent',
      'price.sent',
      'price.confirmed',
      'price.launched',
    ]);
    // Not even by a mistake in the app can a workspace write a price.
    const app = new pg.Client({ connectionString: h.appUrl });
    await app.connect();
    await expect(app.query('update price_requests set price = 1')).rejects.toThrow(/permission denied/);
    await app.end();
  });

  it('the Master Console changes every section, by the rules of the Console', async () => {
    await subscriptions(true);
    const m = (await master('get', '/manifest', 'connection')).body;
    const scopeOf = (type: string) => m.commands.find((c: { type: string }) => c.type === type).scope;
    let n = 0;
    const send = (
      mode: string,
      type: string,
      targetId: string | null,
      params: object,
      baseVersion: string | null,
      id: string,
    ) => master('post', '/commands', scopeOf(type), { id, mode, type, targetId, params, baseVersion });
    const rows = async (list: string, q: string) =>
      (
        await master(
          'get',
          `/${list}?q=${encodeURIComponent(q)}`,
          m.resources.find((r: { resource: string }) => r.resource === list).scope,
        )
      ).body.items;
    /** Preview, then do it, as the Master Console does. The preview says the same and changes nothing. */
    const run = async (type: string, targetId: string | null, params: object = {}) => {
      const id = `all-${String(++n).padStart(6, '0')}`;
      const before = (await db.query('select count(*)::int as n from console_audit')).rows[0].n;
      const mails = sent.length;
      const seen = (await send('preview', type, targetId, params, null, id)).body;
      await mail.settled();
      expect((await db.query('select count(*)::int as n from console_audit')).rows[0].n, type).toBe(before);
      expect(sent.length, type).toBe(mails);
      if (seen.outcome !== 'preview') return seen;
      const done = (await send('execute', type, targetId, params, seen.version, id)).body;
      expect(done, `${type} ${JSON.stringify(done)}`).toMatchObject({ outcome: 'applied' });
      expect(done.changes, type).toEqual(seen.changes);
      expect((await send('execute', type, targetId, params, seen.version, id)).body).toEqual(done);
      await mail.settled();
      return done;
    };
    await saveMail(settings());

    const all = ['copilot', 'reports', 'sample_requests', 'member_questions', 'sampintel'];
    const price = { currency: 'INR', monthlyPrice: 999.5, trialDays: 7, userLimit: 5 };
    expect((await run('plan.create', null, { name: 'X', ...price })).outcome).toBe('refused');
    await run('plan.create', null, { name: 'Master plan', ...price, features: 'reports,copilot' });
    const [plan] = await rows('plans', 'Master plan');
    expect(plan.fields).toMatchObject({ featureKeys: 'reports,copilot', yearly: null, monthly: 999.5 });
    const cheaper = await run('plan.update', plan.id, {
      name: 'Master plan',
      ...price,
      monthlyPrice: 500,
      features: 'reports',
    });
    expect(cheaper.changes).toEqual([
      { field: 'monthly', label: 'Monthly', from: 999.5, to: 500 },
      { field: 'features', label: 'Features', from: 'Reports, Copilot', to: 'Reports' },
    ]);

    await run('organisation.create', null, {
      name: 'Section Ltd',
      slug: 'section',
      adminName: 'Sue',
      adminEmail: 'sue@section.example.invalid',
      planId: plan.id,
    });
    const org = (await rows('organisations', 'Section Ltd'))[0];
    expect(org.fields).toMatchObject({ plan: 'Master plan', subscription: 'Trial' });
    expect(org.commands).toContain('organisation.invite');
    const sub = await run('organisation.subscription', org.id, {
      planId: plan.id,
      featuresOn: 'sampintel',
      userLimit: 1,
      note: 'VIP',
    });
    expect(sub.client).toEqual({ id: org.id, name: 'Section Ltd' });
    expect(sub.changes).toEqual(
      expect.arrayContaining([
        { field: 'subscription', label: 'Subscription', from: 'Trial', to: 'Active' },
        { field: 'featuresOn', label: 'Extra features', from: null, to: 'SampIntel AI' },
        { field: 'ownLimit', label: 'Own limit of active people', from: null, to: 1 },
      ]),
    );
    const page = (await master('get', `/organisations/${org.id}`, 'clients.read')).body;
    expect(page.sections[1].rows.filter((r: { on: boolean }) => r.on).map((r: { name: string }) => r.name)).toEqual([
      'Reports',
      'SampIntel AI',
    ]);
    await run('organisation.rename', org.id, { name: 'Section Limited' });
    expect((await run('organisation.suspend', org.id, { reason: '' })).outcome).toBe('refused');
    await run('organisation.suspend', org.id, { reason: 'Not paid' });
    expect((await call(owner, 'get', `/workspaces/${org.id}`)).body).toMatchObject({
      status: 'suspended',
      name: 'Section Limited',
    });
    await run('organisation.reinstate', org.id, { reason: 'Paid' });
    expect(
      (await master('get', `/workspace-history?parent=${org.id}`, 'audit.read')).body.items[0].fields,
    ).toMatchObject({
      who: 'Master Console: Mia Master',
      what: 'Workspace reinstated',
      reason: 'Paid',
    });

    const [sue] = await rows('users', 'sue@section');
    const linked = await run('user.password-link', sue.id);
    expect(JSON.stringify(linked)).not.toContain('reset#');
    expect(ofKind('sue@section.example.invalid').at(-1)!.mail.subject).toContain('Choose a new password');
    await run('user.disable', sue.id, { reason: 'Left' });
    expect((await run('user.password-link', sue.id)).outcome).toBe('refused');
    await run('user.enable', sue.id, { reason: 'Back' });

    await run('feature.off', 'reports');
    expect((await rows('features', 'Reports'))[0].fields.status).toBe('Off');
    await run('feature.on', 'reports');
    expect((await send('preview', 'feature.off', 'nothing', {}, null, 'all-nothing')).body.outcome).toBe('refused');

    const ticket = (
      await db.query(
        "insert into platform_tickets (tenant_id, user_id, category, subject) values ($1, $2, 'question', 'Section help') returning id",
        [org.id, sue.id],
      )
    ).rows[0].id;
    await run('ticket.reply', ticket, { message: 'Here is how.' });
    await run('ticket.note', ticket, { message: 'Call them.' });
    const admins = (await master('get', '/admins', 'admins.read')).body.items;
    const ownerId = admins.find((x: { fields: { email: string } }) => x.fields.email === OWNER).id;
    const t = await run('ticket.update', ticket, { status: 'resolved', priority: 'high', assignedTo: ownerId });
    expect(t.changes.map((c: { field: string }) => c.field).sort()).toEqual(['assignee', 'priority', 'status']);
    expect((await master('get', `/tickets/${ticket}`, 'tickets.read')).body.sections[0].messages).toMatchObject([
      { text: 'Here is how.' },
      { text: 'Call them.', note: expect.any(String) },
    ]);
    const enquiry = (
      await db.query(
        "insert into site_enquiries (tenant_id, name, email, company, topic, message, page) values ($1, 'Eve', 'eve@example.invalid', 'Eve Co', 'demo', 'Hello', '/') returning id",
        [org.id],
      )
    ).rows[0].id;
    await run('enquiry.answered', enquiry);
    expect((await master('get', `/enquiries/${enquiry}`, 'enquiries.read')).body).toMatchObject({
      row: { fields: { status: 'Answered' } },
      sections: [{ messages: [{ text: 'Hello' }] }],
    });

    const invited = await run('admin.invite', null, {
      name: 'Ned',
      email: 'ned@samp360.example.invalid',
      role: 'support',
    });
    expect(invited.outcome, JSON.stringify(invited)).toBe('applied');
    expect(JSON.stringify(invited)).not.toContain('set-password');
    const [ned] = await rows('admins', 'ned@samp360.example.invalid');
    await run('admin.role', ned.id, { role: 'viewer' });
    await run('admin.password-link', ned.id, { resetCode: true });
    await run('admin.disable', ned.id);
    await run('admin.enable', ned.id);
    // The last primary admin stays, or nobody could manage the Console any more.
    for (const x of admins) if (x.fields.roleKey === 'owner' && x.id !== ownerId) await run('admin.disable', x.id);
    expect((await run('admin.disable', ownerId)).message).toMatch(/only active primary admin/);

    await run('settings.security', 'security', {
      sessionHours: 4,
      lockAfter: 5,
      lockMinutes: 15,
      adminDomains: 'example.invalid',
    });
    expect((await call(owner, 'get', '/settings')).body.security).toMatchObject({
      sessionHours: 4,
      adminDomains: ['example.invalid'],
    });
    await run('settings.security', 'security', { sessionHours: 8, lockAfter: 5, lockMinutes: 15 });
    await run('settings.subscriptions', 'subscriptions', { on: true, endingSoonDays: 10, defaultPlanId: plan.id });
    await run('settings.subscriptions', 'subscriptions', { on: true, endingSoonDays: 14 });
    const form = 'https://www.sampledge.com/register?product=samp360diy';
    await run('settings.accounts', 'accounts', { registerUrl: form });
    expect((await h.http.get('/api/v1/auth/oidc')).body).toMatchObject({ registerUrl: form, emailOnly: true });
    expect((await run('settings.accounts', 'accounts', { registerUrl: 'http://x' })).outcome).toBe('refused');
    await run('settings.support', 'support', { ticketsOpen: true, hours: '9 to 18' });
    expect((await run('settings.support', 'security', { ticketsOpen: true })).outcome).toBe('refused');

    // A link whose mail does not go is not made.
    refuse = 'EAUTH';
    const links = async () => (await db.query('select count(*)::int as n from password_resets')).rows[0].n;
    const had = await links();
    const [now] = await rows('users', 'sue@section');
    const failed = await send('execute', 'user.password-link', now.id, {}, now.version, 'all-failed');
    expect(failed.body).toMatchObject({ outcome: 'refused', message: expect.stringContaining('Nothing was changed') });
    expect(await links()).toBe(had);
    refuse = null;

    const other = {
      id: 'all-scope',
      mode: 'preview',
      type: 'plan.archive',
      targetId: plan.id,
      params: {},
      baseVersion: null,
    };
    expect((await master('post', '/commands', 'clients.write', other)).status).toBe(403);
    expect((await master('post', '/commands', 'clients.write', { ...other, type: 'nothing' })).status).toBe(404);
    expect((await send('execute', 'plan.archive', plan.id, {}, 'old', 'all-older')).body.outcome).toBe('conflict');
    await run('plan.archive', plan.id);
    await run('plan.reopen', plan.id);
    expect(all.length).toBe(m.modules.length);

    // Free: plans can be prepared, and nothing of them shows on a workspace.
    await run('settings.subscriptions', 'subscriptions', { on: false, endingSoonDays: 14 });
    const free = (await master('get', '/manifest', 'connection')).body;
    const types = (x: typeof m) => x.commands.map((c: { type: string }) => c.type);
    expect(types(m).filter((c: string) => !types(free).includes(c))).toEqual(['organisation.subscription']);
    expect(free.scopes).toEqual(m.scopes);
    expect(free).toMatchObject({ plans: { readScope: 'plans.read', writeScope: 'plans.write' } });
    const columns = free.resources.find((r: { resource: string }) => r.resource === 'organisations').columns;
    expect(columns.map((c: { key: string }) => c.key)).not.toContain('plan');
    expect((await rows('organisations', 'Section Limited'))[0].fields).toMatchObject({ plan: null, planId: null });
    expect((await master('get', '/stats', 'stats.read')).body).not.toHaveProperty('clientsTrial');
    expect((await master('get', `/organisations/${org.id}`, 'clients.read')).body.sections).toHaveLength(1);
  });

  it('a visitor of the website gets a free account without an end or a limit', async () => {
    await saveMail(settings());
    const trial = (await master('get', '/trial', 'trial.read')).body;
    expect(trial).toMatchObject({ blocked: null, days: null, plan: null, plans: [], features: [], limits: [] });
    const settingsOf = { days: 10, plan: null, features: {}, limits: {} };
    expect(
      (await master('post', '/trial', 'trial.write', { baseVersion: trial.version, settings: settingsOf })).body
        .outcome,
    ).toBe('refused');
    const email = 'free@visitor.example.invalid';
    const r = (
      await master('post', '/trial/start', 'trial.start', {
        id: 'free-visitor-1',
        company: '東京',
        name: 'Free Visitor',
        email,
        phone: null,
        country: null,
        source: 'sampledge.com',
      })
    ).body;
    expect(r).toMatchObject({ outcome: 'started', endsAt: null });
    expect((await call(owner, 'get', `/workspaces/${r.client.id}`)).body).toMatchObject({
      slug: expect.stringMatching(/^company-/),
      planId: null,
      userLimit: null,
      featuresOff: [],
    });
    await mail.settled();
    const token = /reset#(\S+)/.exec(ofKind(email)[0]!.mail.text)![1];
    const reset = await h.http.post('/api/v1/auth/reset').set('x-s360-csrf', '1').send({ token, password: PASSWORD });
    expect(reset.status).toBe(204);
    // The address alone is enough, and a forgotten password goes through the mail server of the platform.
    const a = request.agent(h.app.getHttpServer());
    const post = (path: string, body: object) => a.post(`/api/v1/auth/${path}`).set('x-s360-csrf', '1').send(body);
    expect((await post('login', { email, password: 'wrong-password-1' })).status).toBe(401);
    expect((await post('login', { email: 'nobody@visitor.example.invalid', password: PASSWORD })).status).toBe(401);
    expect((await post('login', { email, password: PASSWORD })).body.stage).toBe('mfa_setup');
    expect((await post('forgot', { email })).status).toBe(202);
    await Promise.all(h.app.get(AccountsService).outbox);
    expect(ofKind(email).at(-1)!.mail.subject).toContain('Choose a new password');

    // The same address in a second workspace: with one password it asks which, with another it knows.
    const two = await tenant(h, 'second');
    await db.query('update users set email = $1 where tenant_id = $2', [email, two.tenantId]);
    const both = (await post('login', { email, password: PASSWORD })).body;
    expect(both).toMatchObject({ stage: 'workspace', workspaces: [{}, {}] });
    expect((await post('login', { tenant: 'second', email, password: PASSWORD })).body.stage).toBe('mfa_setup');
    await db.query('update users set password_hash = $1 where tenant_id = $2', [
      await AuthService.hashPassword('another-password-42'),
      two.tenantId,
    ]);
    expect((await post('login', { email, password: 'another-password-42' })).body.stage).toBe('mfa_setup');
    for (let i = 0; i < 5; i++) await post('login', { email, password: 'wrong-password-1' });
    expect((await post('login', { email, password: PASSWORD })).status).toBe(423);
  });

  it('with subscriptions on, a visitor gets a trial, set from the Master Console', async () => {
    await subscriptions(true);
    const get = async () => (await master('get', '/trial', 'trial.read')).body;
    const save = async (s: object) =>
      (
        await master('post', '/trial', 'trial.write', {
          baseVersion: (await get()).version,
          settings: { features: {}, limits: {}, ...s },
        })
      ).body;
    const start = (id: string, email: string, company = 'Café Trial') =>
      master('post', '/trial/start', 'trial.start', {
        id,
        company,
        name: 'V',
        email,
        phone: '+91 1',
        country: 'IN',
        source: 'sampledge.com',
      });
    const plan = (
      await call(owner, 'post', '/plans', {
        name: 'Trial plan',
        description: '',
        currency: 'INR',
        monthlyPrice: null,
        yearlyPrice: null,
        trialDays: 0,
        userLimit: 3,
        features: ['reports'],
        ...website,
      })
    ).body.id;
    await saveMail(settings());
    // Before anybody saved: a plan in use, as it is.
    const first = await get();
    expect(first.plans.map((p: { value: string }) => p.value)).toContain(first.plan);
    expect(await save({ days: 10, plan: null })).toMatchObject({
      outcome: 'refused',
      fields: { plan: expect.any(String) },
    });
    expect(await save({ days: 0, plan })).toMatchObject({ outcome: 'refused', fields: { days: expect.any(String) } });
    expect(await save({ days: 10, plan, features: { nope: true }, limits: { users: 0 } })).toMatchObject({
      fields: { nope: expect.any(String), users: expect.any(String) },
    });
    const set = await save({ days: 10, plan, features: { copilot: true, reports: false }, limits: { users: 2 } });
    expect(set).toMatchObject({
      outcome: 'applied',
      status: { blocked: null, days: 10, plan, limits: [{ value: 2 }] },
    });
    expect(
      set.status.features.filter((f: { included: boolean }) => f.included).map((f: { key: string }) => f.key),
    ).toEqual(['copilot']);
    expect(
      (
        await master('post', '/trial', 'trial.write', {
          baseVersion: 'old',
          settings: { days: 1, plan, features: {}, limits: {} },
        })
      ).body.outcome,
    ).toBe('conflict');
    expect((await call(owner, 'get', '/trial')).body).toEqual(set.status);
    // Another plan: what the form showed stays, unless it was changed there.
    const wide = (
      await call(owner, 'post', '/plans', {
        name: 'Wide plan',
        description: '',
        currency: 'INR',
        monthlyPrice: null,
        yearlyPrice: null,
        trialDays: 0,
        userLimit: null,
        features: ['reports', 'sampintel'],
        ...website,
      })
    ).body.id;
    const moved = (await save({ days: 10, plan: wide })).status;
    expect(moved).toMatchObject({ plan: wide, features: set.status.features, limits: set.status.limits });
    expect((await save({ days: 10, plan })).status).toMatchObject({
      plan,
      features: set.status.features,
      limits: set.status.limits,
    });

    await call(owner, 'post', `/plans/${plan}/status`, { status: 'archived' });
    expect((await start('visitor-0', 'zero@trial.example.invalid')).body).toMatchObject({
      outcome: 'refused',
      message: expect.stringContaining('archived'),
    });
    await call(owner, 'post', `/plans/${plan}/status`, { status: 'active' });
    const email = 'visitor@trial.example.invalid';
    const both = await Promise.all([start('visitor-1', email), start('visitor-1', email)]);
    expect(both[0]!.body).toMatchObject({ outcome: 'started', client: { name: 'Café Trial' } });
    expect(both[1]!.body).toEqual(both[0]!.body);
    const { client, endsAt } = both[0]!.body;
    expect(Math.round((Date.parse(endsAt) - Date.now()) / 86_400_000)).toBeGreaterThanOrEqual(10);
    await mail.settled();
    expect(ofKind(email)).toHaveLength(1);
    expect(ofKind(email)[0]!.mail.text).toContain('reset#');
    expect((await call(owner, 'get', `/workspaces/${client.id}`)).body).toMatchObject({
      subscription: 'trial',
      activeUsers: 1,
      userLimit: 2,
      featuresOff: ['reports', 'sample_requests', 'member_questions', 'sampintel'],
    });
    const count = async () => (await db.query('select count(*)::int as n from tenants')).rows[0].n;
    const had = await count();
    expect((await start('visitor-2', email.toUpperCase())).body.outcome).toBe('exists');
    const two = await Promise.all([
      start('visitor-3', 'a@twins.example.invalid'),
      start('visitor-4', 'b@twins.example.invalid'),
    ]);
    expect(two.map((r) => r.body.outcome)).toEqual(['started', 'started']);
    expect(await count()).toBe(had + 2);

    const text = ofKind(email)[0]!.mail.text;
    const password = 'A-long-first-password-42';
    const token = /reset#(\S+)/.exec(text)![1];
    expect(
      (await h.http.post('/api/v1/auth/reset').set('x-s360-csrf', '1').send({ token, password })).status,
    ).toBeLessThan(300);

    await saveMail(settings({ automatic: { 'client.invitation': false } }));
    expect((await get()).blocked).toMatch(/switched off/);
    expect((await start('visitor-5', 'late@trial.example.invalid')).body.outcome).toBe('refused');
    expect(await count()).toBe(had + 2);
    expect(
      (await call(owner, 'get', '/audit')).body.items.some(
        (e: { after: { source?: string } }) => e.after?.source === 'sampledge.com',
      ),
    ).toBe(true);
  });

  it('the first page counts what is there', async () => {
    const o = (await call(owner, 'get', '/overview')).body;
    const n = await db.query(
      "select count(*)::int as n, count(*) filter (where status = 'active')::int as active from tenants",
    );
    expect(o.workspaces).toMatchObject({ total: n.rows[0].n, active: n.rows[0].active });
    expect(o.newWorkspaces).toHaveLength(12);
    expect(o.newWorkspaces.at(-1).n).toBe(n.rows[0].n);
  });
});
