import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { AutopilotUpdate } from '@s360/contracts';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { AutopilotService } from './autopilot.service.js';

@Controller()
export class AutopilotController {
  constructor(private readonly autopilot: AutopilotService) {}

  @Get('autopilot')
  @RequirePermissions('projects.read')
  overview(@Ctx() ctx: RequestContext) {
    return this.autopilot.overview(ctx);
  }

  /** Settings, progress against the straight line to the field end, each cell's plan, delivery, quality, timeline. */
  @Get('projects/:id/autopilot')
  @RequirePermissions('projects.read')
  view(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.autopilot.view(ctx, id);
  }

  /** Turning it on also needs execution.approve, and the project in automatic mode. */
  @Put('projects/:id/autopilot')
  @RequirePermissions('automation.manage')
  update(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(AutopilotUpdate)) body: AutopilotUpdate,
  ) {
    return this.autopilot.update(ctx, id, body);
  }
}
