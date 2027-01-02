import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
import { proxy } from './proxy';

afterEach(() => vi.unstubAllGlobals());
const open = (path: string) => proxy(new NextRequest(`https://app.example${path}`));

it('leads to the sign-in page when the website does not answer', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('refused')));
  const r = await open('/');
  expect(r.status).toBe(307);
  // Next refuses anything but a full address here.
  expect(new URL(r.headers.get('location')!).href).toBe('https://app.example/login');
  expect((await open('/login')).status).toBe(200);
});
it('shows the website at the same address when it answers', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null)));
  const r = await open('/');
  expect(r.headers.get('location')).toBeNull();
  expect(r.headers.get('x-middleware-rewrite')).toBe('http://127.0.0.1:3100/');
});
