import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ExecutionMode, SendingNextBatch, SendingPlanStart } from '@s360/contracts';
import { z } from 'zod';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SendingService } from './sending.service.js';

/** Look at the plan for another number of days or another way before confirming it. */
const PlanQuery = z.object({
  days: z.coerce.number().int().min(1).max(30).optional(),
  way: ExecutionMode.optional(),
});

@Controller('projects/:id/sending-plan')
export class SendingController {
  constructor(private readonly sending: SendingService) {}

  @Get()
  @RequirePermissions('projects.read')
  view(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(PlanQuery)) q: z.infer<typeof PlanQuery>,
  ) {
    return this.sending.view(ctx, id, q);
  }

  /** Automatic also needs execution.approve, and Manual invitations.dispatch, because its first batch goes now. */
  @Post()
  @HttpCode(200)
  @RequirePermissions('automation.manage')
  start(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SendingPlanStart)) body: SendingPlanStart,
  ) {
    return this.sending.start(ctx, id, body);
  }

  @Post('next-batch')
  @HttpCode(200)
  @RequirePermissions('invitations.dispatch')
  next(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SendingNextBatch)) body: SendingNextBatch,
  ) {
    return this.sending.next(ctx, id, body);
  }
}
