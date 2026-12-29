import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { QuickSetupRequest } from '@s360/contracts';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { QUICK_SETUP_PERMISSIONS } from '../ingestion/launch.js';
import { QuickService } from './quick.service.js';

@Controller('projects')
export class QuickController {
  constructor(private readonly quick: QuickService) {}

  @Get(':id/quick-setup')
  @RequirePermissions('projects.read', 'audience.read')
  plan(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.quick.plan(ctx, id);
  }

  @Post(':id/quick-setup')
  @HttpCode(200)
  @RequirePermissions(...QUICK_SETUP_PERMISSIONS)
  run(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(QuickSetupRequest)) body: QuickSetupRequest,
  ) {
    return this.quick.run(ctx, id, body);
  }
}
