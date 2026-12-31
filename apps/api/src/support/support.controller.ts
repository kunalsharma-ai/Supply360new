import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { SupportCreate, SupportReply, SupportStatus, type SupportRequest } from '@s360/contracts';
import { notifications, supportMessages, supportRequests, users, withTenant, type Db, type Tx } from '@s360/db';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { notifyHolders } from '../accounts/accounts.service.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DB } from '../db/db.module.js';

const isSupport = (ctx: RequestContext) => ctx.permissions.includes('settings.manage');

/**
 * Questions from staff to their own admins (whoever may change the settings). Everyone may ask and sees their own
 * requests; admins see and answer all of them.
 */
@Controller('support')
export class SupportController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  private async open(tx: Tx, ctx: RequestContext, id: string) {
    const [r] = await tx.select().from(supportRequests).where(eq(supportRequests.id, id)).for('update').limit(1);
    // Someone else's request does not exist as far as the caller can tell.
    if (!r || (r.userId !== ctx.userId && !isSupport(ctx))) throw problem.notFound('Request not found');
    return r;
  }

  @Get()
  list(@Ctx() ctx: RequestContext): Promise<{ items: SupportRequest[]; canAnswer: boolean }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({ r: supportRequests, name: users.name })
        .from(supportRequests)
        .innerJoin(users, eq(users.id, supportRequests.userId))
        .where(isSupport(ctx) ? undefined : eq(supportRequests.userId, ctx.userId))
        .orderBy(desc(supportRequests.updatedAt))
        .limit(100);
      const ids = rows.map((x) => x.r.id);
      const all = ids.length
        ? await tx
            .select({ m: supportMessages, name: users.name })
            .from(supportMessages)
            .innerJoin(users, eq(users.id, supportMessages.authorId))
            .where(inArray(supportMessages.requestId, ids))
            .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id))
        : [];
      return {
        canAnswer: isSupport(ctx),
        items: rows.map(({ r, name }) => ({
          id: r.id,
          topic: r.topic as SupportRequest['topic'],
          subject: r.subject,
          page: r.page,
          status: r.status as SupportRequest['status'],
          mine: r.userId === ctx.userId,
          askedBy: name,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          messages: all
            .filter((x) => x.m.requestId === r.id)
            .map((x) => ({
              id: x.m.id,
              author: x.name,
              fromSupport: x.m.authorId !== r.userId,
              body: x.m.body,
              at: x.m.createdAt.toISOString(),
            })),
        })),
      };
    });
  }

  @Post()
  create(@Ctx() ctx: RequestContext, @Body(new ZodPipe(SupportCreate)) b: SupportCreate) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const [r] = await tx
        .insert(supportRequests)
        .values({
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          topic: b.topic,
          subject: b.subject,
          page: b.page ?? null,
        })
        .returning({ id: supportRequests.id });
      await tx
        .insert(supportMessages)
        .values({ tenantId: ctx.tenantId, requestId: r!.id, authorId: ctx.userId, body: b.message });
      await notifyHolders(tx, ctx.tenantId, 'settings.manage', {
        kind: 'support.requested',
        title: `${ctx.name} asks for help`,
        body: b.subject,
        link: '/help?view=requests',
      });
      await this.audit.write(tx, actorOf(ctx), {
        action: 'support.requested',
        targetType: 'support_request',
        targetId: r!.id,
      });
      return { id: r!.id };
    });
  }

  @Post(':id/messages')
  reply(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SupportReply)) b: { message: string },
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const r = await this.open(tx, ctx, id);
      const own = r.userId === ctx.userId;
      await tx
        .insert(supportMessages)
        .values({ tenantId: ctx.tenantId, requestId: id, authorId: ctx.userId, body: b.message });
      await tx
        .update(supportRequests)
        .set({ status: own ? 'open' : 'answered', updatedAt: new Date() })
        .where(eq(supportRequests.id, id));
      const link = '/help?view=requests';
      if (own)
        await notifyHolders(tx, ctx.tenantId, 'settings.manage', {
          kind: 'support.replied',
          title: `${ctx.name} wrote again`,
          body: r.subject,
          link,
        });
      else
        await tx.insert(notifications).values({
          tenantId: ctx.tenantId,
          userId: r.userId,
          severity: 'info',
          kind: 'support.answered',
          title: `${ctx.name} answered your question`,
          body: r.subject,
          link,
        });
      return { ok: true };
    });
  }

  @Post(':id/status')
  @HttpCode(200)
  status(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SupportStatus)) b: { status: 'open' | 'closed' },
  ) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await this.open(tx, ctx, id);
      await tx
        .update(supportRequests)
        .set({ status: b.status, updatedAt: new Date() })
        .where(eq(supportRequests.id, id));
      return { ok: true };
    });
  }
}
