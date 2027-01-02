import { generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { EMPTY_SUBSCRIPTION, type MailSettings } from '@s360/contracts';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AlertSendError, type Mail, type SmtpConfig } from '../src/alerts/transport.js';
import { AuthService } from '../src/auth/auth.service.js';
import { ConsoleMail } from '../src/console/console.mail.js';
import { signRequest } from '../src/master/signing.js';
import { codeFor, PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const keyLine = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const SECRET = 'mail-secret-4711';
const OWNER = 'owner@samp360.example.invalid';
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
    };
    const p = await call(owner, 'post', '/plans', plan);
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect((await call(owner, 'post', '/plans', plan)).status).toBe(409);
    const sub = { ...EMPTY_SUBSCRIPTION, planId: p.body.id };
    const path = `/workspaces/${t.tenantId}/subscription`;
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
  });

  it('tickets go both ways, and notes of the team stay with the team', async () => {
    await tenant(h, 'asking');
    await tenant(h, 'curious');
    const a = (await signIn(h, 'asking', 'admin@asking.example.invalid')).agent;
    const b = (await signIn(h, 'curious', 'admin@curious.example.invalid')).agent;
    const post = (x: typeof a, p: string, body?: object) =>
      x.post(`/api/v1/team-support${p}`).set('x-s360-csrf', '1').send(body);
    const made = await post(a, '', { category: 'plan', subject: 'More people', message: 'We need room for ten more.' });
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
    for (const r of m.resources) {
      const a = await master('get', `/${r.resource}?limit=2`, r.scope);
      expect(a.status, `${r.resource} ${JSON.stringify(a.body)}`).toBe(200);
      const shown = r.columns.map((c: { key: string }) => c.key).sort();
      for (const i of a.body.items) expect(Object.keys(i.fields).sort(), r.resource).toEqual(shown);
      if (a.body.next)
        expect(
          (await master('get', `/${r.resource}?limit=2&after=${encodeURIComponent(a.body.next)}`, r.scope)).status,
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
