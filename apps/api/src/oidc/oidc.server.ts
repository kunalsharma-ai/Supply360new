import type { OidcProblem } from '@s360/contracts';
import { createHash, randomBytes } from 'node:crypto';
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet, type JWTVerifyOptions } from 'jose';
import { assertPublicHttps } from '../common/egress.js';

/** What the connection needs for one sign-in. */
export interface OidcClient {
  issuer: string;
  clientId: string;
  secret: string;
  redirectUri: string;
}
export interface OidcPerson {
  issuer: string;
  sub: string;
  /** Null unless the identity server has confirmed it. */
  email: string | null;
  name: string;
  /** The sign-in there, for logging out. */
  sid: string | null;
  idToken: string;
}
interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}
/** `problem` is for the sign-in page, the message for the Console. Neither holds anything the server said about secrets. */
export class OidcError extends Error {
  constructor(
    readonly problem: OidcProblem,
    message: string,
  ) {
    super(message);
  }
}
export const random = () => randomBytes(32).toString('base64url');
const STEP_MS = 5000;

/** Talks to the OIDC server. In production only over https, and never to an address inside our own network. */
export class OidcServer {
  constructor(private readonly strict: boolean) {}

  private async call(url: string, init: RequestInit = {}) {
    try {
      if (this.strict) await assertPublicHttps(url);
      return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(STEP_MS) });
    } catch {
      throw new OidcError('unreachable', 'The OIDC server could not be reached at a public https address');
    }
  }
  private json = (r: Response) => r.json().catch(() => null) as Promise<Record<string, unknown> | null>;

  private async discover(issuer: string): Promise<Discovery> {
    const r = await this.call(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
    const d = r.ok ? await this.json(r) : null;
    const has = (k: keyof Discovery) => typeof d?.[k] === 'string' && URL.canParse(d[k] as string);
    if (!d || !has('authorization_endpoint') || !has('token_endpoint') || !has('jwks_uri'))
      throw new OidcError('unreachable', 'There is no OIDC server at this address. Check the issuer address.');
    if (d.issuer !== issuer)
      throw new OidcError(
        'unreachable',
        `The OIDC server calls itself ${String(d.issuer).slice(0, 200)}. Enter exactly that address.`,
      );
    if (this.strict && new URL(d.authorization_endpoint as string).protocol !== 'https:')
      throw new OidcError('unreachable', 'The sign-in page of the OIDC server does not use https');
    return d as unknown as Discovery;
  }

  /** The address that opens the OIDC server, with PKCE. */
  async address(
    c: OidcClient,
    a: { state: string; nonce: string; verifier: string; button: string | null; loginHint?: string | null },
  ) {
    const to = new URL((await this.discover(c.issuer)).authorization_endpoint);
    const query = {
      response_type: 'code',
      client_id: c.clientId,
      redirect_uri: c.redirectUri,
      scope: 'openid email profile',
      state: a.state,
      nonce: a.nonce,
      code_challenge: createHash('sha256').update(a.verifier).digest('base64url'),
      code_challenge_method: 'S256',
      ...(a.button ? { kc_idp_hint: a.button } : {}),
      ...(a.loginHint ? { login_hint: a.loginHint } : {}),
    };
    for (const [k, v] of Object.entries(query)) to.searchParams.set(k, v);
    return to.toString();
  }

  private exchange(c: OidcClient, d: Discovery, code: string, verifier: string) {
    const basic = `${encodeURIComponent(c.clientId)}:${encodeURIComponent(c.secret)}`;
    return this.call(d.token_endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${Buffer.from(basic).toString('base64')}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: c.redirectUri,
        code_verifier: verifier,
      }),
    });
  }
  private async keys(d: Discovery) {
    const k = await this.json(await this.call(d.jwks_uri));
    if (!Array.isArray(k?.keys) || !k.keys.length)
      throw new OidcError('unreachable', 'The OIDC server publishes no signing keys');
    return k as unknown as JSONWebKeySet;
  }

  /** Every check of the answer is here. Nothing about the person is believed before all of them have passed. */
  async identify(c: OidcClient, code: string, a: { nonce: string; verifier: string }): Promise<OidcPerson> {
    const invalid = (why: string) => new OidcError('invalid', why);
    const d = await this.discover(c.issuer);
    const r = await this.exchange(c, d, code, a.verifier);
    const token = (await this.json(r))?.id_token;
    if (!r.ok || typeof token !== 'string') throw invalid('The OIDC server did not confirm the sign-in');
    const p = await this.verified(c, d, token, { requiredClaims: ['exp', 'sub'] }).catch((e: unknown) => {
      throw e instanceof OidcError ? e : invalid('The answer of the OIDC server is not valid');
    });
    if (p.nonce !== a.nonce) throw invalid('The answer of the OIDC server belongs to another sign-in');
    return {
      issuer: c.issuer,
      sub: p.sub!,
      email:
        typeof p.email === 'string' && p.email.length <= 254 && p.email_verified === true
          ? p.email.trim().toLowerCase()
          : null,
      name: typeof p.name === 'string' ? p.name.trim().slice(0, 120) : '',
      sid: typeof p.sid === 'string' ? p.sid.slice(0, 300) : null,
      idToken: token,
    };
  }

  private async verified(c: OidcClient, d: Discovery, token: string, more: JWTVerifyOptions) {
    const keys = createLocalJWKSet(await this.keys(d));
    const { payload } = await jwtVerify(token, keys, {
      issuer: c.issuer,
      audience: c.clientId,
      algorithms: ['RS256', 'PS256', 'ES256'],
      clockTolerance: 30,
      ...more,
    });
    return payload;
  }

  /** Who has logged out at the identity server, or null for a token that is not a fresh and genuine message about it. */
  async loggedOut(
    c: OidcClient,
    token: string,
  ): Promise<{ sid: string | null; sub: string | null; jti: string } | null> {
    const d = await this.discover(c.issuer);
    const p = await this.verified(c, d, token, {
      requiredClaims: ['iat', 'jti'],
      maxTokenAge: '2 minutes',
    }).catch((e: unknown) => {
      if (e instanceof OidcError) throw e;
      return null;
    });
    const events = p?.events as Record<string, unknown> | undefined;
    const sid = typeof p?.sid === 'string' ? p.sid : null;
    const sub = typeof p?.sub === 'string' ? p.sub : null;
    const genuine =
      !!events && typeof events === 'object' && 'http://schemas.openid.net/event/backchannel-logout' in events;
    if (!p || !genuine || 'nonce' in p || !(sid || sub)) return null;
    return { sid, sub, jti: p.jti! };
  }

  /** Where the browser goes to log out there too. Null when the server offers none. */
  async endAddress(c: OidcClient, idToken: string, back: string): Promise<string | null> {
    const { end_session_endpoint: at } = await this.discover(c.issuer);
    if (typeof at !== 'string' || !URL.canParse(at)) return null;
    const to = new URL(at);
    if (this.strict && to.protocol !== 'https:') return null;
    to.searchParams.set('id_token_hint', idToken);
    to.searchParams.set('post_logout_redirect_uri', back);
    to.searchParams.set('client_id', c.clientId);
    return to.toString();
  }

  /** Null when everything fits. A made-up code: a server that knows the client complains about the code only. */
  async check(c: OidcClient): Promise<string | null> {
    try {
      const d = await this.discover(c.issuer);
      await this.keys(d);
      const error = (await this.json(await this.exchange(c, d, 'check', random())))?.error;
      return error === 'invalid_grant' ? null : 'The OIDC server did not accept the client ID or the client secret';
    } catch (e) {
      return e instanceof OidcError ? e.message : 'The check failed';
    }
  }
}
