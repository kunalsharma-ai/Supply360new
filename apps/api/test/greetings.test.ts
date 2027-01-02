import { DEFAULT_SETUP, type GreetingAdmin, type GreetingInput } from '@s360/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
let c: pg.Client;
let agent: Awaited<ReturnType<typeof signIn>>['agent'];
const csrf = { 'x-s360-csrf': '1' };
const today = new Date().toISOString().slice(0, 10);
const year = Number(today.slice(0, 4));
const put = (path: string, body: object) => agent.put(`/api/v1/greetings${path}`).set(csrf).send(body);
const post = (path: string, body: object) => agent.post(`/api/v1/greetings${path}`).set(csrf).send(body);
const next = async (at: string, extra = {}) =>
  (await post('/next', { at, date: today, hour: 9, ...extra })).body.greeting;
const setup = (rules: object = {}, more = {}) =>
  put('', { ...DEFAULT_SETUP, perDay: 10, ...more, rules: { ...DEFAULT_SETUP.rules, ...rules } });
const only = (...kinds: string[]) =>
  setup(Object.fromEntries(Object.entries(DEFAULT_SETUP.rules).map(([k, r]) => [k, { ...r, on: kinds.includes(k) }])));
const forget = () => c.query('truncate greetings_seen');
const message = (m: Partial<GreetingInput>) => ({
  kind: 'daily',
  title: 'Hello {name}',
  line: '',
  from: null,
  to: null,
  yearly: false,
  ...m,
});
const project = async (lifecycle: string) => {
  const [conn] = (await c.query(`select id, tenant_id from source_connections limit 1`)).rows;
  const { rows } = await c.query(
    `insert into projects (tenant_id, connection_id, source, source_project_id, project_code, name, source_status, lifecycle, content_hash)
     values ($1, $2, 'samptrek', $3, $3, 'Coffee habits', 'LIVE', $4, 'x') returning id`,
    [conn.tenant_id, conn.id, `G${Math.random()}`, lifecycle],
  );
  return rows[0].id as string;
};

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'alpha');
  await tenant(h, 'beta');
  ({ agent } = await signIn(h, 'alpha', 'admin@alpha.example.invalid'));
  c = new pg.Client({ connectionString: h.adminUrl });
  await c.connect();
  await c.query(
    `insert into source_connections (tenant_id, kind, mode, name, webhook_secret_sealed, vendor_code) select id, 'samptrek', 'fixture', 'x', 'x', 'S360' from tenants where slug = 'alpha'`,
  );
});
afterAll(async () => {
  await c?.end();
  await h?.close();
});

describe('greetings', () => {
  it('welcomes a new person once, and the next sign-in with a message of its own', async () => {
    await only('first', 'login');
    expect(await next('signin')).toMatchObject({ kind: 'first', scene: 'reveal', film: true });
    const second = await next('signin');
    expect(second).toMatchObject({ kind: 'login', sky: 'morning' });
    expect(second.title).toContain('Admin');
    expect(await next('signin')).toBeNull();
  });

  it('shows the film once for each person, or as often as an admin decides', async () => {
    await forget();
    await only('story', 'login');
    expect(await next('signin')).toMatchObject({ kind: 'story', key: 'story', film: true });
    expect(await next('signin')).toMatchObject({ kind: 'login' });
    expect(await next('open')).toBeNull();
    await setup({ story: { ...DEFAULT_SETUP.rules.story, every: 'month' } });
    expect(await next('signin')).toMatchObject({ kind: 'story', key: `story:${today.slice(0, 7)}` });
    expect((await next('signin'))?.kind).not.toBe('story');
    await put('/mine', { ...(await agent.get('/api/v1/greetings/mine')).body, off: ['story'] });
    await forget();
    expect((await next('signin'))?.kind).not.toBe('story');
    await put('/mine', { ...(await agent.get('/api/v1/greetings/mine')).body, off: [] });
  });

  it('says welcome back after three days, not sooner', async () => {
    await forget();
    await only('back', 'login');
    const [u] = (await c.query(`select id, tenant_id from users where email = 'admin@alpha.example.invalid'`)).rows;
    const add = (days: number) =>
      c.query(
        `insert into sessions (tenant_id, user_id, stage, expires_at, created_at)
         values ($1, $2, 'full', now(), now() - make_interval(days => $3))`,
        [u.tenant_id, u.id, days],
      );
    await add(5);
    expect(await next('signin')).toMatchObject({ kind: 'back', scene: 'path' });
    await forget();
    await add(1);
    expect(await next('signin')).toMatchObject({ kind: 'login' });
  });

  it('greets once a day on Home, and never right after another greeting', async () => {
    await forget();
    await only('login', 'daily');
    await next('signin');
    expect(await next('open')).toBeNull();
    await forget();
    expect(await next('open')).toMatchObject({ kind: 'daily', scene: 'sunrise', film: false });
    await c.query(`update greetings_seen set created_at = now() - interval '5 hours'`);
    expect(await next('open')).toBeNull();
  });

  it('remembers birthday and start date, which nobody else can read', async () => {
    await forget();
    await only('birthday', 'anniversary');
    const mine = {
      off: [],
      birthday: today.slice(5),
      startedOn: `${year - 3}${today.slice(4)}`,
      sound: false,
      volume: 40,
    };
    expect((await put('/mine', mine)).status).toBe(200);
    expect((await agent.get('/api/v1/greetings/mine')).body).toEqual(mine);
    expect(await next('signin')).toMatchObject({ kind: 'birthday', sky: 'festive' });
    const a = await next('signin');
    expect(a.kind).toBe('anniversary');
    expect(a.title + a.line).toContain('3 years');
    expect(await next('signin')).toBeNull();
    expect((await put('/mine', { ...mine, birthday: '13-40' })).status).toBe(400);
    const { agent: other } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    expect((await other.get('/api/v1/greetings/mine')).body.birthday).toBeNull();
    const audit = await agent.get('/api/v1/audit');
    expect(JSON.stringify(audit.body)).not.toContain('startedOn');
  });

  it('celebrates what really happened to a project, once', async () => {
    await forget();
    await only('milestone', 'arrived', 'live', 'closed');
    const id = await project('imported');
    expect(await next('open')).toBeNull();
    expect(await next('project', { projectId: id })).toMatchObject({ kind: 'arrived', scene: 'launch' });
    // Live without a launch on record says nothing.
    await c.query(`update projects set lifecycle = 'live' where id = $1`, [id]);
    expect(await next('project', { projectId: id })).toBeNull();
    const moved = (from: string, to: string) =>
      c.query(
        `insert into audit_logs (tenant_id, action, target_type, target_id, details)
         select tenant_id, 'project.lifecycle_changed', 'project', id::text, $2 from projects where id = $1`,
        [id, JSON.stringify({ from, to })],
      );
    await moved('paused', 'live');
    expect(await next('project', { projectId: id })).toBeNull();
    await moved('ready', 'live');
    expect((await next('project', { projectId: id })).title).toContain('Coffee habits');
    expect(await next('project', { projectId: id })).toBeNull();

    await c.query(
      `insert into notifications (tenant_id, kind, severity, title, body, link)
       select tenant_id, 'target_achieved', 'info', 't', 'b', '/delivery?project=' || id from projects where id = $1`,
      [id],
    );
    expect(await next('open')).toMatchObject({ kind: 'milestone', scene: 'confetti' });
    expect(await next('open')).toBeNull();
  });

  it('follows the switches, roles, daily limit and personal choices', async () => {
    await only('login');
    const tries: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
      ['all off', () => setup({}, { on: false }), () => only('login')],
      [
        'other role',
        () =>
          setup({
            login: { ...DEFAULT_SETUP.rules.login, roles: ['read_only'] },
            first: { ...DEFAULT_SETUP.rules.first, on: false },
            daily: { ...DEFAULT_SETUP.rules.daily, on: false },
          }),
        () => only('login'),
      ],
      [
        'own choice',
        () => put('/mine', { off: ['login'], birthday: null, startedOn: null, sound: false, volume: 40 }),
        () => put('/mine', { off: [], birthday: null, startedOn: null, sound: false, volume: 40 }),
      ],
    ];
    for (const [name, close, open] of tries) {
      await forget();
      await close();
      const got = await next('signin');
      expect(got?.kind === 'login', name).toBe(false);
      await open();
      await forget();
      expect(await next('signin'), name).toMatchObject({ kind: 'login' });
    }
    await forget();
    await setup({}, { perDay: 1 });
    expect(await next('signin')).not.toBeNull();
    expect(await next('signin')).toBeNull();
  });

  it('gives one greeting to two tabs that ask together', async () => {
    await forget();
    await only('login');
    const got = await Promise.all([next('signin'), next('signin'), next('signin')]);
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it('lets an admin write, change, archive and schedule messages, and nobody else', async () => {
    await forget();
    await only('occasion');
    const own = message({ kind: 'occasion', title: 'Happy Founders Day, {name}', from: today, to: today });
    const made = await post('/messages', own);
    expect(made.status).toBe(201);
    const list = async () => (await agent.get('/api/v1/greetings')).body as GreetingAdmin;
    expect((await list()).messages.find((m) => m.id === made.body.id)).toMatchObject({
      archived: false,
      builtIn: false,
    });
    for (const m of (await list()).messages.filter((x) => x.kind === 'occasion' && x.builtIn))
      expect((await post(`/messages/${m.id}/archive`, { archived: true })).status).toBe(200);
    expect(await next('signin')).toMatchObject({
      kind: 'occasion',
      scene: 'lights',
      title: 'Happy Founders Day, Admin',
    });
    expect(await next('signin')).toBeNull();

    expect((await put('/messages/login-1', message({ kind: 'login', title: 'Namaste, {name}' }))).status).toBe(200);
    expect((await list()).messages.find((m) => m.id === 'login-1')).toMatchObject({
      title: 'Namaste, {name}',
      edited: true,
    });
    expect((await put('/messages/login-1', message({}))).body.code).toBe('kind_fixed');
    expect((await put('/messages/nothing', message({}))).status).toBe(404);
    expect((await post('/messages', message({ title: 'Hi {secret}' }))).status).toBe(400);

    const { agent: beta } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    const theirs = (await beta.get('/api/v1/greetings')).body as GreetingAdmin;
    expect(theirs.messages.some((m) => m.id === made.body.id || m.edited)).toBe(false);
    expect(
      (await beta.post(`/api/v1/greetings/messages/${made.body.id}/archive`).set(csrf).send({ archived: true })).status,
    ).toBe(404);

    await agent
      .post('/api/v1/users')
      .set(csrf)
      .send({ email: 'ro@alpha.example.invalid', name: 'Ro', password: PASSWORD, roles: ['read_only'] });
    const { agent: ro } = await signIn(h, 'alpha', 'ro@alpha.example.invalid');
    expect((await ro.put('/api/v1/greetings').set(csrf).send(DEFAULT_SETUP)).status).toBe(403);
    expect((await ro.post('/api/v1/greetings/messages').set(csrf).send(own)).status).toBe(403);
    expect((await ro.post('/api/v1/greetings/next').set(csrf).send({ at: 'open', date: today, hour: 9 })).status).toBe(
      200,
    );
  });
});
