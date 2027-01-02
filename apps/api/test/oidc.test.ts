import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { generateKeyPairSync } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';
import pg from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { OidcSettings, OidcWho } from '@s360/contracts';
import { AuthService } from '../src/auth/auth.service.js';
import { newToken } from '../src/accounts/links.js';
import { ConsoleMail } from '../src/console/console.mail.js';
import { signRequest } from '../src/master/signing.js';
import { codeFor, startHarness, type Harness } from './harness.js';

const PASSWORD = 'correct-horse-battery-42';
const SECRET = 'oidc-client-secret-4711';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const line = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
type Agent = ReturnType<typeof request.agent>;

/** A small OIDC server. `say` changes the next ID token; `seen` keeps what was sent to it. */
async function provider() {
  const keys = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk: JWK = { ...(await exportJWK(keys.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map<string, Record<string, unknown>>();
  const seen: URLSearchParams[] = [];
  const p = { issuer: '', codes, seen, other: other.privateKey as CryptoKey, sign: keys.privateKey as CryptoKey };
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const json = (v: unknown, status = 200) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(v));
      };
      const at = `${p.issuer}`;
      if (req.url === '/.well-known/openid-configuration')
        return json({
          issuer: at,
          authorization_endpoint: `${at}/auth`,
          token_endpoint: `${at}/token`,
          jwks_uri: `${at}/jwks`,
          end_session_endpoint: `${at}/end`,
        });
      if (req.url === '/jwks') return json({ keys: [jwk] });
      if (req.url !== '/token') return json({}, 404);
      const basic = Buffer.from(req.headers.authorization!.slice(6), 'base64').toString();
      if (basic !== `s360:${SECRET}`) return json({ error: 'invalid_client' }, 401);
      const form = new URLSearchParams(body);
      seen.push(form);
      const claims = codes.get(form.get('code')!);
      if (!claims) return json({ error: 'invalid_grant' }, 400);
      codes.delete(form.get('code')!);
      const { iss, aud, exp, wrongKey, ...rest } = claims;
      const t = new SignJWT(rest)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer((iss as string) ?? at)
        .setAudience((aud as string) ?? 's360')
        .setExpirationTime((exp as number) ?? '5m');
      json({ id_token: await t.sign(wrongKey ? p.other : p.sign) });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  p.issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  /** A message about somebody who has logged out there. */
  const logout = (claims: Record<string, unknown>, age = 0) =>
    new SignJWT({ events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...claims })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(p.issuer)
      .setAudience('s360')
      .setIssuedAt(Math.floor(Date.now() / 1000) - age)
      .setExpirationTime('5m')
      .setJti(Math.random().toString(36))
      .sign(p.sign);
  return { ...p, logout, close: () => new Promise((r) => server.close(r)) };
}

describe('sign-in through the OIDC server', () => {
  let h: Harness;
  let db: pg.Client;
  let idp: Awaited<ReturnType<typeof provider>>;
  const logged: string[] = [];
  const write = process.stderr.write.bind(process.stderr);
  const out = process.stdout.write.bind(process.stdout);

  const master = async (method: 'get' | 'post', path: string, scope: string, body?: object) => {
    const text = body ? JSON.stringify(body) : '';
    const url = `/api/v1/master/v1${path}`;
    const token = signRequest({
      privateKey,
      keyId: 'k_test',
      app: 'samp360-diy',
      actor: { id: 'm1', name: 'Mia Master' },
      scope,
      method,
      path: url,
      body: text,
    });
    const r = h.http[method](url).set('authorization', `Bearer ${token}`);
    return (await (body ? r.set('content-type', 'application/json').send(text) : r)) as request.Response;
  };
  const status = async () => (await master('get', '/oidc', 'oidc.read')).body;
  const save = async (more: Partial<OidcSettings> = {}, baseVersion?: string) =>
    (
      await master('post', '/oidc', 'oidc.write', {
        baseVersion: baseVersion ?? (await status()).version,
        settings: {
          enabled: true,
          issuer: idp.issuer,
          clientId: 's360',
          buttons: [{ id: 'google', name: 'Google' }],
          newAccounts: 'approval',
          ...more,
        },
      })
    ).body;
  const person = (sub: string, email: string, more: object = {}) => ({
    sub,
    email,
    email_verified: true,
    name: 'Pat',
    ...more,
  });
  const browser = () => request.agent(h.app.getHttpServer());
  /** From the button to the way back. */
  const through = async (claims: Record<string, unknown>, a = browser(), use = a) => {
    const go = await a.get('/api/v1/auth/oidc/start?button=google');
    const to = new URL(go.headers.location!);
    const code = Math.random().toString(36).slice(2);
    idp.codes.set(code, { nonce: to.searchParams.get('nonce'), ...claims });
    const url = `/api/v1/auth/oidc/callback?state=${to.searchParams.get('state')}&code=${code}`;
    const back = await use.get(url);
    return { a: use, to, url, back: back.headers.location! };
  };
  const post = (a: Agent, path: string, body: object) => a.post(`/api/v1${path}`).set('x-s360-csrf', '1').send(body);
  const who = async (a: Agent): Promise<OidcWho> => (await a.get('/api/v1/auth/oidc/who')).body;
  const user = async (tenant: string, email: string, statusOf = 'active') =>
    (
      await db.query(
        `insert into users (tenant_id, email, name, roles, password_hash, status)
         values ((select id from tenants where slug = $1), $2, 'Pat', '{project_manager}', $3, $4) returning id`,
        [tenant, email, await AuthService.hashPassword(PASSWORD), statusOf],
      )
    ).rows[0].id as string;
  const finish = async (a: Agent, response: { otpauthUri: string }) => {
    expect((await a.get('/api/v1/auth/me')).status).toBe(401);
    expect((await post(a, '/auth/mfa', { code: codeFor(response.otpauthUri), remember: true })).status).toBe(200);
    return (await a.get('/api/v1/auth/me')).body;
  };

  beforeAll(async () => {
    idp = await provider();
    h = await startHarness({ MASTER_CONSOLE_KEYS: `k_test=${line}` }, true);
    db = new pg.Client({ connectionString: h.adminUrl });
    await db.connect();
    await db.query("insert into tenants (slug, name) values ('acme', 'Acme'), ('beta', 'Beta'), ('gone', 'Gone')");
    await db.query("update tenants set status = 'suspended' where slug = 'gone'");
    for (const s of [process.stderr, process.stdout])
      s.write = ((v: string | Uint8Array) => {
        logged.push(String(v));
        return true;
      }) as typeof s.write;
  });
  beforeEach(async () => {
    const r = await save({ clientSecret: SECRET });
    expect(r.outcome, JSON.stringify(r)).toBe('applied');
  });
  afterAll(async () => {
    process.stderr.write = write;
    process.stdout.write = out;
    await db.end();
    await h.close();
    await idp.close();
  });

  it('is not there without the Console', async () => {
    const off = await startHarness();
    expect((await off.http.get('/api/v1/auth/oidc')).body).toEqual({
      buttons: [],
      newAccounts: 'off',
      emailOnly: false,
      registerUrl: null,
    });
    expect((await off.http.get('/api/v1/auth/oidc/start')).headers.location).toMatch(/\/login\?problem=off$/);
    expect((await off.http.get('/api/v1/auth/oidc/who')).status).toBe(401);
    await off.close();
  });

  it('is set up from the Master Console, and the secret stays here', async () => {
    const now = await status();
    expect(now).toMatchObject({ live: true, hasSecret: true, newAccounts: 'approval', buttonsFromServer: false });
    expect(now.redirectUris[0]).toMatch(/\/api\/v1\/auth\/oidc\/callback$/);
    expect((await master('post', '/oidc', 'oidc.read', {})).status).toBe(403);
    expect(await save({}, '0')).toMatchObject({ outcome: 'conflict' });
    expect(await save({ issuer: 'https://evil.example.com' })).toMatchObject({
      outcome: 'refused',
      fields: { clientSecret: expect.any(String) },
    });
    expect(await save({ clientId: 'other' })).toMatchObject({ outcome: 'refused' });
    expect(await save({ newAccounts: 'create' as never })).toMatchObject({
      outcome: 'refused',
      fields: { newAccounts: expect.any(String) },
    });
    expect((await status()).issuer).toBe(idp.issuer);
    expect((await master('post', '/oidc/test', 'oidc.write', {})).body).toMatchObject({ ok: true });
    await save({ clientSecret: 'wrong-secret' });
    expect((await status()).lastTest).toBeNull();
    expect((await master('post', '/oidc/test', 'oidc.write', {})).body).toMatchObject({
      ok: false,
      message: expect.stringContaining('client secret'),
    });
    expect((await h.http.get('/api/v1/auth/oidc')).body).toEqual({
      buttons: [{ id: 'google', name: 'Google' }],
      newAccounts: 'approval',
      emailOnly: true,
      registerUrl: null,
    });
  });

  it('opens an account after its password once, then by issuer and subject alone', async () => {
    const id = await user('acme', 'pat@acme.example.invalid');
    const mine = person('sub-pat', 'Pat@Acme.example.invalid');
    const { a, to, url, back } = await through(mine);
    expect(back).toMatch(/\/login\?via=oidc$/);
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: 's360',
      kc_idp_hint: 'google',
      code_challenge_method: 'S256',
    });
    expect(idp.seen.at(-1)!.get('code_verifier')).toHaveLength(43);
    // The same way back a second time, in the same browser, counts for nothing.
    expect((await browser().get(url)).headers.location).toMatch(/problem=expired/);
    expect((await who(a)).workspaces).toEqual([{ slug: 'acme', name: 'Acme', needsPassword: true }]);
    expect((await post(a, '/auth/oidc/enter', { workspace: 'acme' })).body.code).toBe('password_needed');
    expect((await post(a, '/auth/oidc/enter', { workspace: 'acme', password: 'nope' })).status).toBe(401);
    expect((await post(a, '/auth/oidc/enter', { workspace: 'beta', password: PASSWORD })).status).toBe(403);
    expect((await db.query('select 1 from user_identities where user_id = $1', [id])).rowCount).toBe(0);
    const first = await post(a, '/auth/oidc/enter', { workspace: 'acme', password: PASSWORD });
    expect(first.body.stage).toBe('mfa_setup');
    expect(await finish(a, first.body)).toMatchObject({ user: { id }, tenant: { slug: 'acme' } });
    // Used up.
    expect((await a.get('/api/v1/auth/oidc/who')).status).toBe(401);

    // The address changed at the provider: still the same person, without a password but with the second step.
    const again = await through(person('sub-pat', 'new@elsewhere.example.invalid'));
    expect((await who(again.a)).workspaces).toEqual([{ slug: 'acme', name: 'Acme', needsPassword: false }]);
    expect((await post(again.a, '/auth/oidc/enter', { workspace: 'acme' })).body).toEqual({ stage: 'mfa_challenge' });
    // It belongs to one Sampledge account. Somebody else who got hold of the address is told of none.
    const thief = await through(person('sub-thief', 'pat@acme.example.invalid'));
    expect((await who(thief.a)).workspaces).toEqual([]);
    // A password still works as before.
    expect(
      (await post(browser(), '/auth/login', { tenant: 'acme', email: 'pat@acme.example.invalid', password: PASSWORD }))
        .body,
    ).toEqual({ stage: 'mfa_challenge' });

    await db.query("update users set status = 'disabled' where id = $1", [id]);
    const shut = await through(mine);
    expect((await who(shut.a)).workspaces).toEqual([]);
    expect((await post(shut.a, '/auth/oidc/enter', { workspace: 'acme' })).status).toBe(403);
  });

  it('refuses every answer that does not fit', async () => {
    const ok = person('sub-x', 'x@acme.example.invalid');
    const cases: [string, Record<string, unknown>, string][] = [
      ['nonce', { ...ok, nonce: 'another' }, 'invalid'],
      ['audience', { ...ok, aud: 'someone-else' }, 'invalid'],
      ['issuer', { ...ok, iss: 'https://evil.example.com' }, 'invalid'],
      ['signature', { ...ok, wrongKey: true }, 'invalid'],
      ['expired', { ...ok, exp: Math.floor(Date.now() / 1000) - 120 }, 'invalid'],
      ['unverified', { ...ok, email_verified: false }, 'unverified'],
      ['text instead of yes', { ...ok, email_verified: 'true' }, 'unverified'],
    ];
    for (const [name, claims, problem] of cases)
      expect((await through(claims)).back, name).toMatch(new RegExp(`/login\\?problem=${problem}$`));
    expect((await through(ok, browser(), browser())).back, 'another browser').toMatch(/problem=expired$/);
    const a = browser();
    await a.get('/api/v1/auth/oidc/start?button=google');
    expect((await a.get('/api/v1/auth/oidc/callback?state=x&code=y')).headers.location).toMatch(/problem=expired$/);
    expect((await a.get('/api/v1/auth/oidc/start?button=github')).headers.location).toMatch(/problem=off$/);
    expect((await status()).recent[0]).toMatchObject({ result: 'refused' });
  });

  it('asks the admin of the workspace for a new account, once, and links it when they approve', async () => {
    const mine = person('sub-new', 'new@acme.example.invalid');
    const ask = (a: Agent, workspace = 'acme') => post(a, '/auth/oidc/ask', { tenant: workspace, name: 'New Person' });
    const two = [await through(mine), await through(mine)];
    expect(await who(two[0]!.a)).toMatchObject({ workspaces: [], newAccounts: 'approval' });
    const pending = () => db.query("select * from access_requests where email = 'new@acme.example.invalid'");
    expect((await pending()).rowCount).toBe(0);
    expect((await Promise.all(two.map((t) => ask(t.a)))).map((r) => r.status)).toEqual([202, 202]);
    const rows = (await pending()).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ password_hash: null, oidc_sub: 'sub-new', email_verified_at: expect.any(Date) });
    // An unknown or suspended workspace gets the same answer.
    for (const w of ['nowhere', 'gone']) expect((await ask((await through(mine)).a, w)).status).toBe(202);
    expect((await pending()).rowCount).toBe(1);

    await user('acme', 'boss@acme.example.invalid');
    await db.query("update users set roles = '{tenant_admin}' where email = 'boss@acme.example.invalid'");
    const boss = browser();
    const login = { tenant: 'acme', email: 'boss@acme.example.invalid', password: PASSWORD };
    await finish(boss, (await post(boss, '/auth/login', login)).body);
    const url = `/access-requests/${rows[0].id}/decision`;
    expect((await post(boss, url, { decision: 'approve', roles: ['project_manager'] })).status).toBe(200);
    const { a } = await through(mine);
    expect((await who(a)).workspaces).toEqual([{ slug: 'acme', name: 'Acme', needsPassword: false }]);
    const entered = await post(a, '/auth/oidc/enter', { workspace: 'acme' });
    expect(await finish(a, entered.body)).toMatchObject({ user: { email: 'new@acme.example.invalid' } });
    expect((await db.query("select 1 from console_admins where email = 'new@acme.example.invalid'")).rowCount).toBe(0);
  });

  const identity = (path: 'find' | 'state', body: object, issuer = idp.issuer) =>
    master('post', `/identity/${path}`, path === 'find' ? 'identity.read' : 'identity.write', { issuer, ...body });
  const loggedOut = (token: string) =>
    h.http.post('/api/v1/auth/oidc/backchannel-logout').type('form').send({ logout_token: token });
  const me = async (a: Agent) => (await a.get('/api/v1/auth/me')).status;

  it('starts at one address, keeps the page somebody wanted, and never leads away', async () => {
    const m = (await master('get', '/manifest', 'connection')).body;
    expect(m.identity.startUrl).toMatch(/\/api\/v1\/auth\/oidc\/start$/);
    const mine = person('sub-start', 'start@acme.example.invalid');
    const back = async (wanted: string) => {
      const a = browser();
      const to = new URL(
        (await a.get('/api/v1/auth/oidc/start').query({ return: wanted, login_hint: 'start@acme.example.invalid' }))
          .headers.location!,
      );
      expect(to.searchParams.get('login_hint')).toBe('start@acme.example.invalid');
      expect(to.searchParams.has('kc_idp_hint')).toBe(false);
      idp.codes.set('start', { nonce: to.searchParams.get('nonce'), ...mine });
      const r = await a.get(`/api/v1/auth/oidc/callback?state=${to.searchParams.get('state')}&code=start`);
      return new URL(r.headers.location!).searchParams.get('next');
    };
    expect(await back('/prices?x=1')).toBe('/prices?x=1');
    for (const bad of ['https://evil.example.com', '//evil.example.com', '/\\evil.example.com', '/api/v1/x', 'x'])
      expect(await back(bad), bad).toBeNull();
  });

  it('a one-time link stands for the password, once', async () => {
    const id = await user('acme', 'link@acme.example.invalid');
    const other = await user('beta', 'link-other@acme.example.invalid');
    const tid = (await db.query("select id from tenants where slug = 'acme'")).rows[0].id;
    const { token, hash } = newToken(tid);
    const add = (userId: string, h2: string) =>
      db.query(
        "insert into password_resets (tenant_id, user_id, token_hash, expires_at) select tenant_id, id, $2, now() + interval '1 hour' from users where id = $1",
        [userId, h2],
      );
    const foreign = newToken(tid);
    await add(id, hash);
    await add(other, foreign.hash);
    const { a } = await through(person('sub-link', 'link@acme.example.invalid'));
    const enter = (link: string) => post(a, '/auth/oidc/enter', { workspace: 'acme', link });
    expect((await enter(foreign.token)).body.code).toBe('link_invalid');
    const r = await enter(token);
    expect(r.body.stage).toBe('mfa_setup');
    await finish(a, r.body);
    const reset = { token, password: PASSWORD };
    expect((await post(browser(), '/auth/reset', reset)).body.code).toBe('link_invalid');
    const told = await db.query("select 1 from notifications where user_id = $1 and kind = 'account.linked'", [id]);
    expect(told.rowCount).toBe(1);
  });

  it('a registration with a Sampledge account has no password, and its invitation opens the sign-in', async () => {
    await db.query(`insert into console_settings (key, value) values ('email', $1)`, [
      JSON.stringify({
        host: 'smtp.example.com',
        port: 587,
        security: 'starttls',
        username: null,
        fromName: 'S',
        fromEmail: 's@example.com',
        replyTo: null,
        automatic: { 'client.invitation': true },
      }),
    ]);
    const mails: string[] = [];
    const mail = h.app.get(ConsoleMail);
    mail.transport = {
      async email(_, m) {
        mails.push(m.text);
      },
      async webhook() {},
    };
    const email = 'fresh@visitor.example.invalid';
    const start = (id: string, issuer: string) =>
      master('post', '/trial/start', 'trial.start', {
        id,
        company: 'Fresh Ltd',
        name: 'Fresh',
        email,
        phone: null,
        country: null,
        source: 'sampledge.com',
        identity: { issuer, sub: 'sub-fresh' },
      });
    expect((await start('fresh-visitor-0', 'https://evil.example.com')).body.outcome).toBe('refused');
    expect((await start('fresh-visitor-1', idp.issuer)).body.outcome).toBe('started');
    await mail.settled();
    expect(mails).toHaveLength(1);
    expect(mails[0]).toContain('/api/v1/auth/oidc/start');
    expect(mails[0]).not.toContain('reset#');
    const { a } = await through(person('sub-fresh', email));
    const w = (await who(a)).workspaces;
    expect(w).toEqual([{ slug: 'fresh-ltd', name: 'Fresh Ltd', needsPassword: false }]);
    await finish(a, (await post(a, '/auth/oidc/enter', { workspace: 'fresh-ltd' })).body);
    expect((await a.get('/api/v1/auth/oidc/link')).body).toMatchObject({ linked: true, canUnlink: false });
    const unlink = await a.delete('/api/v1/auth/oidc/link').set('x-s360-csrf', '1');
    expect(unlink.body.code).toBe('no_password');
  });

  it('links and unlinks for somebody who is signed in', async () => {
    await user('acme', 'old@acme.example.invalid');
    const a = browser();
    const login = { tenant: 'acme', email: 'old@acme.example.invalid', password: PASSWORD };
    await finish(a, (await post(a, '/auth/login', login)).body);
    const link = async () => (await a.get('/api/v1/auth/oidc/link')).body;
    expect(await link()).toMatchObject({ available: true, linked: false, waiting: null });
    const to = new URL((await a.get('/api/v1/auth/oidc/start?purpose=link')).headers.location!);
    idp.codes.set('linking', {
      nonce: to.searchParams.get('nonce'),
      ...person('sub-old', 'else@where.example.invalid'),
    });
    const r = await a.get(`/api/v1/auth/oidc/callback?state=${to.searchParams.get('state')}&code=linking`);
    expect(r.headers.location).toMatch(/\/account\?link=1$/);
    expect((await link()).waiting).toEqual({ email: 'else@where.example.invalid' });
    // On the way to a link nobody gets in with it.
    expect((await post(a, '/auth/oidc/enter', { workspace: 'acme' })).status).toBe(401);
    expect((await post(a, '/auth/oidc/link', {})).status).toBe(204);
    expect(await link()).toMatchObject({ linked: true, canUnlink: true, waiting: null });
    expect((await who((await through(person('sub-old', 'x@y.example.invalid'))).a)).workspaces).toHaveLength(1);
    expect((await a.delete('/api/v1/auth/oidc/link').set('x-s360-csrf', '1')).status).toBe(204);
    expect(await link()).toMatchObject({ linked: false });
  });

  it('logs out here and there, in both directions', async () => {
    await user('acme', 'bye@acme.example.invalid');
    const mine = person('sub-bye', 'bye@acme.example.invalid', { sid: 'sid-1' });
    const first = await through(mine);
    const r = await post(first.a, '/auth/oidc/enter', { workspace: 'acme', password: PASSWORD });
    const uri = r.body.otpauthUri;
    await finish(first.a, r.body);
    const sealed = (await db.query("select oidc_id_token from sessions where oidc_sid = 'sid-1'")).rows;
    expect(sealed).toHaveLength(2);
    for (const s of sealed) expect(s.oidc_id_token).not.toMatch(/^eyJ/);

    const sub = 'sub-bye';
    const event = { 'http://schemas.openid.net/event/backchannel-logout': {} };
    for (const [name, token] of [
      ['old', await idp.logout({ sid: 'sid-1', sub }, 300)],
      ['nonce', await idp.logout({ sid: 'sid-1', sub, nonce: 'n' })],
      ['event', await idp.logout({ sid: 'sid-1', sub, events: {} })],
      ['nobody', await idp.logout({ events: event })],
      ['text', 'not-a-token-at-all-really'],
    ] as const)
      expect((await loggedOut(token)).status, name).toBe(400);
    expect((await loggedOut(await idp.logout({ sid: 'another', sub }))).status).toBe(200);
    expect(await me(first.a)).toBe(200);
    const token = await idp.logout({ sid: 'sid-1', sub });
    expect((await loggedOut(token)).status).toBe(200);
    expect((await loggedOut(token)).status).toBe(400);
    expect(await me(first.a)).toBe(401);

    const second = await through({ ...mine, sid: 'sid-2' });
    await post(second.a, '/auth/oidc/enter', { workspace: 'acme' });
    const code = { code: codeFor(uri, 1), remember: true };
    expect((await post(second.a, '/auth/mfa', code)).status).toBe(200);
    const out2 = await post(second.a, '/auth/logout', {});
    const end = new URL(out2.body.to);
    expect(end.pathname).toBe('/end');
    expect(end.searchParams.get('id_token_hint')).toMatch(/^eyJ/);
    expect(end.searchParams.get('post_logout_redirect_uri')).toMatch(/\/login$/);
  });

  it('a person suspended everywhere stays out with the old password too, until that is lifted', async () => {
    const email = 'stop@acme.example.invalid';
    const sub = 'sub-stop';
    await user('acme', email);
    await user('beta', email);
    const found = async (e: string | null) => (await identity('find', { sub, email: e })).body.accounts;
    expect((await found(email)).map((x: { linked: boolean }) => x.linked)).toEqual([false, false]);
    expect(await found(null)).toEqual([]);
    expect((await identity('find', { sub, email }, 'https://evil.example.com')).status).toBe(400);
    const { a } = await through(person(sub, email));
    const r = await post(a, '/auth/oidc/enter', { workspace: 'acme', password: PASSWORD });
    await finish(a, r.body);
    const at = (s: number) => new Date(Date.now() + s * 1000).toISOString();
    expect((await identity('state', { sub, active: false, at: at(0) })).body).toEqual({ ok: true, accounts: 1 });
    expect(await me(a)).toBe(401);
    const old = { tenant: 'acme', email, password: PASSWORD };
    expect((await post(browser(), '/auth/login', old)).body.code).toBe('suspended');
    expect((await post(browser(), '/auth/login', { ...old, password: 'wrong-one-123' })).status).toBe(401);
    expect((await through(person(sub, email))).back).toMatch(/problem=suspended$/);
    expect((await found(null))[0]).toMatchObject({ client: { name: 'Acme' }, status: 'suspended', linked: true });
    // An older message that arrives late changes nothing.
    await identity('state', { sub, active: true, at: at(-60) });
    expect((await post(browser(), '/auth/login', old)).body.code).toBe('suspended');
    await identity('state', { sub, active: true, at: at(5) });
    expect((await post(browser(), '/auth/login', old)).body.stage).toBe('mfa_challenge');
    // Known before there is an account here.
    expect((await identity('state', { sub: 'sub-early', active: false, at: at(0) })).body.accounts).toBe(0);
    expect((await through(person('sub-early', 'early@acme.example.invalid'))).back).toMatch(/problem=suspended$/);
    expect((await found(email)).length).toBe(2);
  });

  it('stops at once when it is switched off, and asks for nobody when new accounts are off', async () => {
    const mine = person('sub-late', 'late@acme.example.invalid');
    const waiting = await through(mine);
    await save({ newAccounts: 'off' });
    expect((await post(waiting.a, '/auth/oidc/ask', { tenant: 'acme', name: 'Late Person' })).status).toBe(403);
    await save({ enabled: false });
    expect((await waiting.a.get('/api/v1/auth/oidc/who')).status).toBe(401);
    expect((await h.http.get('/api/v1/auth/oidc')).body.buttons).toEqual([]);
    expect((await h.http.get('/api/v1/auth/oidc/start?button=google')).headers.location).toMatch(/problem=off$/);
    expect((await status()).live).toBe(false);
  });

  it('never shows the secret: not in an answer, a log line or the audit log', async () => {
    const audit = await db.query('select * from console_audit');
    const all = JSON.stringify([await status(), audit.rows, (await db.query('select * from console_settings')).rows]);
    expect(audit.rows.some((r) => r.target === 'Client sign-in (OIDC)')).toBe(true);
    for (const text of [all, logged.join('')]) expect(text).not.toContain(SECRET);
  });
});
