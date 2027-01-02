import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { OidcAsk, OidcEnter } from '@s360/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { SESSION_COOKIE } from '../auth/session-token.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, Public, SignedInbound } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, limits, type Env } from '../config.js';
import { OidcIdentities } from './oidc.identities.js';
import { ATTEMPT_MINUTES, OidcSignIn } from './oidc.signin.js';

const COOKIE = 's360_oidc';
const PATH = '/api/v1/auth/oidc';
const SignInLimit = () => Throttle({ default: { limit: () => limits.login, ttl: 60_000 } });
/** Whatever else stands in the address is left alone: the OIDC server decides what it adds. */
const text = z.string().max(4000).optional().catch(undefined);
const Back = z.object({ state: text, code: text });
const Start = z.object({ button: text, return: text, login_hint: text, purpose: text });
const LogoutToken = z.object({ logout_token: z.string().min(20).max(8000) });

@Controller('auth/oidc')
@Public()
export class OidcController {
  constructor(
    private readonly oidc: OidcSignIn,
    @Inject(ENV) private readonly env: Env,
  ) {}
  private cookieOf = (req: Request) => (req.cookies as Record<string, string> | undefined)?.[COOKIE];
  private go(res: Response, r: { cookie: string } | { problem: string }, to: string) {
    // Lax and not strict: the way back comes from the address of the OIDC server.
    const options = { httpOnly: true, sameSite: 'lax', secure: this.env.COOKIE_SECURE, path: PATH } as const;
    if ('cookie' in r) res.cookie(COOKIE, r.cookie, { ...options, maxAge: ATTEMPT_MINUTES * 60_000 });
    else res.clearCookie(COOKIE, options);
    res.setHeader('cache-control', 'no-store');
    res.redirect(302, 'problem' in r ? `${this.origin}/login?problem=${r.problem}` : to);
  }
  private get origin() {
    return new URL(this.env.WEB_ORIGIN).origin;
  }

  @Get()
  ways() {
    return this.oidc.ways();
  }
  @Get('start')
  @SignInLimit()
  async start(@Query(new ZodPipe(Start)) q: z.infer<typeof Start>, @Res() res: Response) {
    const r = await this.oidc.start({
      button: q.button || null,
      loginHint: q.login_hint?.slice(0, 254) || null,
      returnTo: q.return ?? null,
      purpose: q.purpose === 'link' ? 'link' : 'enter',
    });
    this.go(res, r, 'to' in r ? r.to : '');
  }
  @Get('callback')
  @SignInLimit()
  async callback(@Query(new ZodPipe(Back)) q: z.infer<typeof Back>, @Req() req: Request, @Res() res: Response) {
    const r = await this.oidc.callback(this.cookieOf(req), q);
    const next = 'returnTo' in r && r.returnTo ? `&next=${encodeURIComponent(r.returnTo)}` : '';
    const to = 'purpose' in r && r.purpose === 'link' ? '/account?link=1' : `/login?via=oidc${next}`;
    this.go(res, r, this.origin + to);
  }
  @Get('who')
  who(@Req() req: Request) {
    return this.oidc.who(this.cookieOf(req));
  }
  @Post('enter')
  @HttpCode(200)
  @SignInLimit()
  async enter(
    @Body(new ZodPipe(OidcEnter)) b: OidcEnter,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const client = {
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
      correlationId: req.correlationId ?? 'none',
    };
    const { response, issued } = await this.oidc.enter(this.cookieOf(req), b, client);
    res.clearCookie(COOKIE, { path: PATH });
    res.cookie(SESSION_COOKIE, issued.token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.env.COOKIE_SECURE,
      path: '/',
      maxAge: issued.maxAgeSeconds * 1000,
    });
    return response;
  }
  @Post('ask')
  @HttpCode(202)
  @SignInLimit()
  async ask(@Body(new ZodPipe(OidcAsk)) b: OidcAsk, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.oidc.ask(this.cookieOf(req), b, req.correlationId ?? 'none');
    res.clearCookie(COOKIE, { path: PATH });
    return { status: 'received' };
  }
}

/** For somebody who is signed in: whether their Sampledge account opens this workspace too. */
@Controller('auth/oidc/link')
export class OidcLinkController {
  constructor(private readonly oidc: OidcSignIn) {}
  private cookieOf = (req: Request) => (req.cookies as Record<string, string> | undefined)?.[COOKIE];

  @Get()
  status(@Ctx() ctx: RequestContext, @Req() req: Request) {
    return this.oidc.linkOf(ctx, this.cookieOf(req));
  }
  @Post()
  @HttpCode(204)
  async link(@Ctx() ctx: RequestContext, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.oidc.linkMe(ctx, this.cookieOf(req));
    res.clearCookie(COOKIE, { path: PATH });
  }
  @Delete()
  @HttpCode(204)
  unlink(@Ctx() ctx: RequestContext) {
    return this.oidc.unlinkMe(ctx);
  }
}

/** The identity server calls this itself, without a browser. The signed token is the proof. */
@Controller('auth/oidc/backchannel-logout')
@SignedInbound()
export class OidcLogoutController {
  constructor(private readonly identities: OidcIdentities) {}

  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Header('cache-control', 'no-store')
  async loggedOut(@Body(new ZodPipe(LogoutToken)) b: z.infer<typeof LogoutToken>) {
    if (!(await this.identities.loggedOut(b.logout_token)))
      throw problem.badRequest('invalid_request', 'This is not a valid logout token');
    return {};
  }
}
