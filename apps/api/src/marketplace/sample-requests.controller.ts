import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { AttributeMatchPut, MarketplaceSettings } from '@s360/contracts';
import { z } from 'zod';
import { actorOf } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions, NeedsFeature } from '../common/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { SampleRequestsService } from './sample-requests.service.js';

const Panel = z.string().regex(/^[a-z0-9]{2,10}$/);
const ListQuery = z.object({ project: z.uuid().optional() });
const Key = z.string().min(1).max(200);

/** SampTrek Marketplace sample requests: list, match attributes with MADP, apply to the project, Automatic or Manual. */
@Controller('sample-requests')
@NeedsFeature('sample_requests')
export class SampleRequestsController {
  constructor(private readonly svc: SampleRequestsService) {}

  @Get()
  @RequirePermissions('projects.read')
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.svc.list(ctx.tenantId, q.project);
  }

  @Get('attributes')
  @RequirePermissions('audience.read')
  attributes(@Ctx() ctx: RequestContext) {
    return this.svc.attributes(ctx.tenantId);
  }

  @Put('attributes/:panel/:key')
  @RequirePermissions('quotas.manage')
  match(
    @Ctx() ctx: RequestContext,
    @Param('panel', new ZodPipe(Panel)) panel: string,
    @Param('key', new ZodPipe(Key)) key: string,
    @Body(new ZodPipe(AttributeMatchPut)) body: AttributeMatchPut,
  ) {
    return this.svc.putMatch(ctx.tenantId, actorOf(ctx), panel, key, body);
  }

  @Delete('attributes/:panel/:key')
  @RequirePermissions('quotas.manage')
  unmatch(
    @Ctx() ctx: RequestContext,
    @Param('panel', new ZodPipe(Panel)) panel: string,
    @Param('key', new ZodPipe(Key)) key: string,
  ) {
    return this.svc.deleteMatch(ctx.tenantId, actorOf(ctx), panel, key);
  }

  @Put('settings')
  @RequirePermissions('settings.manage')
  settings(@Ctx() ctx: RequestContext, @Body(new ZodPipe(MarketplaceSettings)) body: MarketplaceSettings) {
    return this.svc.saveSettings(ctx.tenantId, actorOf(ctx), body);
  }

  @Get(':id')
  @RequirePermissions('projects.read')
  get(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(ctx.tenantId, id);
  }

  @Post(':id/apply')
  @HttpCode(200)
  @RequirePermissions('quotas.manage', 'allocation.manage')
  apply(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.apply(ctx, id);
  }
}
