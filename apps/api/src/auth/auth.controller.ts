import { Body, Controller, Get, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Look, SignInRequest, TotpCode, type Me } from '@s360/contracts';
import type { Request, Response } from 'express';
import { Inject } from '@nestjs/common';
import { ENV, limits, type Env } from '../config.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, MfaPendingOk, Public } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuthService, type Issued } from './auth.service.js';
import { OidcConnection } from '../oidc/oidc.settings.js';
import { SESSION_COOKIE } from './session-token.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly oidc: OidcConnection,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private setCookie(res: Response, i: Issued, remember = true) {
    res.cookie(SESSION_COOKIE, i.token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.env.COOKIE_SECURE,
      path: '/',
      // Without an age the browser drops the cookie when it closes. The server's own limit applies either way.
      ...(remember ? { maxAge: i.maxAgeSeconds * 1000 } : {}),
    });
  }

  private client(req: Request) {
    return { ip: req.ip ?? null, userAgent: req.get('user-agent') ?? null, correlationId: req.correlationId ?? 'none' };
  }

  @Public()
  @Throttle({ default: { limit: () => limits.login, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(SignInRequest)) body: SignInRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { response, issued } = await this.auth.login(body, this.client(req));
    if (issued) this.setCookie(res, issued);
    return response;
  }

  @MfaPendingOk()
  @Throttle({ default: { limit: () => limits.login, ttl: 60_000 } })
  @Post('mfa')
  @HttpCode(200)
  async mfa(
    @Ctx() ctx: RequestContext,
    @Body(new ZodPipe(TotpCode)) body: TotpCode,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.setCookie(res, await this.auth.completeMfa(ctx, body.code, this.client(req)), body.remember);
    return { stage: 'session' as const };
  }

  @MfaPendingOk()
  @Post('logout')
  async logout(@Ctx() ctx: RequestContext, @Res({ passthrough: true }) res: Response) {
    const idToken = await this.auth.logout(ctx);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    // Otherwise the next click on a shared computer would sign them straight in again.
    const to = idToken && (await this.oidc.endAddress(idToken));
    res.status(to ? 200 : 204);
    return to ? { to } : undefined;
  }

  @Get('me')
  async me(@Ctx() ctx: RequestContext): Promise<Me> {
    return {
      user: { id: ctx.userId, email: ctx.email, name: ctx.name },
      tenant: { id: ctx.tenantId, slug: ctx.tenantSlug, name: ctx.tenantName },
      roles: ctx.roles,
      permissions: ctx.permissions,
      featuresOff: ctx.featuresOff,
      ...(await this.auth.lookOf(ctx)),
    };
  }

  @Put('me/look')
  @HttpCode(204)
  look(@Ctx() ctx: RequestContext, @Body(new ZodPipe(Look)) look: Look) {
    return this.auth.saveLook(ctx, look);
  }
}
