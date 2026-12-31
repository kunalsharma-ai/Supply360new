import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AccessDecision, ForgotPassword, ResetPassword, SignupRequest, VerifyEmail } from '@s360/contracts';
import type { Request } from 'express';
import type { RequestContext } from '../common/context.js';
import { Ctx, Public, RequirePermissions } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { limits } from '../config.js';
import { AccountsService } from './accounts.service.js';

const SignInLimit = () => Throttle({ default: { limit: () => limits.login, ttl: 60_000 } });

@Controller()
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  /** The answer is the same whether or not the workspace or the account exists. */
  @Public()
  @SignInLimit()
  @Post('auth/signup')
  @HttpCode(202)
  async signup(@Body(new ZodPipe(SignupRequest)) b: SignupRequest, @Req() req: Request) {
    await this.accounts.signup(b, req.correlationId ?? 'none');
    return { status: 'received' };
  }

  @Public()
  @SignInLimit()
  @Post('auth/verify')
  @HttpCode(204)
  verify(@Body(new ZodPipe(VerifyEmail)) b: { token: string }) {
    return this.accounts.verify(b.token);
  }

  @Public()
  @SignInLimit()
  @Post('auth/forgot')
  @HttpCode(202)
  async forgot(@Body(new ZodPipe(ForgotPassword)) b: ForgotPassword, @Req() req: Request) {
    await this.accounts.forgot(b, req.correlationId ?? 'none');
    return { status: 'received' };
  }

  @Public()
  @SignInLimit()
  @Post('auth/reset')
  @HttpCode(204)
  reset(@Body(new ZodPipe(ResetPassword)) b: ResetPassword, @Req() req: Request) {
    return this.accounts.reset(b, req.correlationId ?? 'none');
  }

  @Get('access-requests')
  @RequirePermissions('users.manage')
  list(@Ctx() ctx: RequestContext) {
    return this.accounts.list(ctx);
  }

  @Post('access-requests/:id/decision')
  @HttpCode(200)
  @RequirePermissions('users.manage')
  decide(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(AccessDecision)) d: AccessDecision,
  ) {
    return this.accounts.decide(ctx, id, d);
  }

  @Post('users/:id/password-link')
  @RequirePermissions('users.manage')
  link(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.resetLink(ctx, id);
  }
}
