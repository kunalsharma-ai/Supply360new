import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { SendStart } from '@s360/contracts';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SendService } from './send.service.js';

/** Sending the survey to people, in one press. */
@Controller('projects/:id/sends')
export class SendController {
  constructor(private readonly sends: SendService) {}

  @Get()
  @RequirePermissions('projects.read')
  page(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.sends.page(ctx, id);
  }

  @Post()
  @HttpCode(200)
  @RequirePermissions('invitations.dispatch', 'audience.select')
  start(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SendStart)) body: SendStart,
  ) {
    return this.sends.start(ctx, id, body);
  }

  @Post(':sendId/rest')
  @HttpCode(200)
  @RequirePermissions('invitations.dispatch')
  rest(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sendId', ParseUUIDPipe) sendId: string,
  ) {
    return this.sends.rest(ctx, id, sendId);
  }

  @Post(':sendId/stop')
  @HttpCode(200)
  @RequirePermissions('invitations.dispatch')
  stop(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sendId', ParseUUIDPipe) sendId: string,
  ) {
    return this.sends.stop(ctx, id, sendId);
  }
}
