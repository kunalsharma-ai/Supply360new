import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DEFAULT_SITE } from '@s360/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENV, type Env } from '../src/config.js';
import { signIn, startHarness, tenant, type Harness } from './harness.js';

let h: Harness;
let admin: Awaited<ReturnType<typeof signIn>>['agent'];
const csrf = { 'x-s360-csrf': '1' };
const hello = {
  name: 'Asha Rao',
  email: 'Asha@Example.invalid',
  topic: 'sample',
  message: '300 parents in India, please',
};
const ask = (b: object = {}) =>
  h.http
    .post('/api/v1/site/enquiries')
    .set(csrf)
    .send({ ...hello, ...b });

beforeAll(async () => {
  h = await startHarness();
  await tenant(h, 'alpha');
  await tenant(h, 'beta');
  ({ agent: admin } = await signIn(h, 'alpha', 'admin@alpha.example.invalid'));
});
afterAll(async () => h?.close());

describe('the public website', () => {
  it('works without a workspace behind it', async () => {
    expect((await h.http.get('/api/v1/site')).body).toEqual(DEFAULT_SITE);
    expect((await ask()).status).toBe(404);
    expect((await admin.get('/api/v1/site/admin')).body.runs).toBe(false);
    h.app.get<Env>(ENV).S360_SITE_TENANT = 'alpha';
  });

  it('takes an enquiry, tells the admins, and keeps it from other workspaces', async () => {
    expect((await ask({ website: 'http://spam.example.invalid' })).status).toBe(202);
    expect((await ask({ email: 'nobody' })).status).toBe(400);
    expect((await ask()).status).toBe(202);
    const { items } = (await admin.get('/api/v1/site/enquiries')).body;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: 'Asha Rao', email: 'asha@example.invalid', status: 'new' });
    expect(items[0].tenantId).toBeUndefined();
    expect((await admin.get('/api/v1/notifications')).body.items[0].kind).toBe('site.enquiry');
    const { agent: other } = await signIn(h, 'beta', 'admin@beta.example.invalid');
    expect((await other.get('/api/v1/site/enquiries')).status).toBe(404);
    expect((await other.put('/api/v1/site/admin').set(csrf).send(DEFAULT_SITE)).status).toBe(404);
    expect((await h.http.get('/api/v1/site/enquiries')).status).toBe(401);
    await admin.post(`/api/v1/site/enquiries/${items[0].id}/status`).set(csrf).send({ status: 'answered' });
    expect((await admin.get('/api/v1/site/enquiries')).body.items[0].status).toBe('answered');
    expect((await admin.delete(`/api/v1/site/enquiries/${items[0].id}`).set(csrf)).status).toBe(200);
    expect((await admin.get('/api/v1/site/enquiries')).body.items).toHaveLength(0);
    expect(JSON.stringify((await admin.get('/api/v1/audit')).body)).not.toContain('asha@example.invalid');
  });

  it('shows what an admin changed, and refuses what would break it', async () => {
    const put = (v: object) =>
      admin
        .put('/api/v1/site/admin')
        .set(csrf)
        .send({ ...DEFAULT_SITE, ...v });
    expect(
      (await put({ pages: { '/about': { title: 'All about us' } }, redirects: [{ from: '/old', to: '/about' }] }))
        .status,
    ).toBe(200);
    expect((await h.http.get('/api/v1/site')).body).toMatchObject({ pages: { '/about': { title: 'All about us' } } });
    expect((await put({ redirects: [{ from: '/about', to: '/' }] })).status).toBe(400);
    expect((await put({ tracking: { ga4: '"><script>' } })).status).toBe(400);
  });

  it('checks the live pages', async () => {
    expect((await admin.post('/api/v1/site/check').set(csrf)).body.code).toBe('site_has_no_address');
    const s = createServer((req, res) => {
      const ok = req.url === '/' || req.url === '/sitemap.xml';
      res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' });
      res.end(req.url === '/' ? '<html lang="en"><title>Hi</title><a href="/gone">x</a>' : '');
    }).listen(0);
    h.app.get<Env>(ENV).SITE_URL = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const r = (await admin.post('/api/v1/site/check').set(csrf)).body;
    expect(r.pages).toBe(1);
    expect(r.findings.map((f: { text: string }) => f.text)).toContain('Its link to /gone leads nowhere (404)');
    s.close();
  });
});
