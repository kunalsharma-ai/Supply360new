import { Controller, Get, Inject, Query, Res } from '@nestjs/common';
import { Lifecycle, type ClientUpdate } from '@s360/contracts';
import { auditLogs, clientLogos, projects, withTenant, type Db } from '@s360/db';
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { z } from 'zod';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DB } from '../db/db.module.js';

const ByName = z.object({ name: z.string().max(500).default('') });
type ByName = z.infer<typeof ByName>;

/** The audit actions worth showing as news about a project, and what each one is called there. */
const KINDS: Record<string, ClientUpdate['kind']> = {
  'project.imported': 'imported',
  'project.version_created': 'changed',
  'project.lifecycle_changed': 'state',
  'project.entry_link_approved': 'link',
  'invitations.batch_created': 'batch',
};

/** A client is a name on SampTrek projects; Supply360 shows its SampTrek logo and the news about its projects. */
@Controller('clients')
export class ClientsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  @Get('logo')
  @RequirePermissions('projects.read')
  async logo(@Ctx() ctx: RequestContext, @Query(new ZodPipe(ByName)) q: ByName, @Res() res: Response) {
    const [row] = await withTenant(this.db, ctx.tenantId, (tx) =>
      tx.select().from(clientLogos).where(eq(clientLogos.clientName, q.name)),
    );
    if (!row) throw problem.notFound('No logo for this client');
    // The page asks with the hash in the URL, so a new logo has a new address.
    res.setHeader('content-type', row.contentType);
    res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.setHeader('cache-control', 'private, max-age=604800');
    res.end(Buffer.from(row.data, 'base64'));
  }

  /** The latest news on a client's projects. It says a person did it, never who: that stays in the audit log. */
  @Get('updates')
  @RequirePermissions('projects.read')
  updates(@Ctx() ctx: RequestContext, @Query(new ZodPipe(ByName)) q: ByName): Promise<{ items: ClientUpdate[] }> {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx
        .select({
          id: auditLogs.id,
          at: auditLogs.at,
          action: auditLogs.action,
          to: sql<string | null>`${auditLogs.details}->>'to'`,
          actorId: auditLogs.actorId,
          projectId: projects.id,
          projectCode: projects.projectCode,
          projectName: projects.name,
        })
        .from(auditLogs)
        .innerJoin(
          projects,
          or(
            and(eq(auditLogs.targetType, 'project'), eq(auditLogs.targetId, sql`${projects.id}::text`)),
            and(
              eq(auditLogs.targetType, 'invitation_batch'),
              eq(sql`${auditLogs.details}->>'projectId'`, sql`${projects.id}::text`),
            ),
          ),
        )
        .where(
          and(
            q.name ? eq(projects.clientName, q.name) : isNull(projects.clientName),
            inArray(auditLogs.action, Object.keys(KINDS)),
            // Launching passes through "ready" on its way to live; one line is enough.
            sql`${auditLogs.details}->>'to' is distinct from 'ready'`,
          ),
        )
        .orderBy(desc(auditLogs.at), desc(auditLogs.id))
        .limit(12);
      return {
        items: rows.map((r) => ({
          id: r.id,
          at: r.at.toISOString(),
          kind: KINDS[r.action]!,
          projectId: r.projectId,
          projectCode: r.projectCode,
          projectName: r.projectName,
          to: Lifecycle.safeParse(r.to).data ?? null,
          byPerson: !!r.actorId,
        })),
      };
    });
  }
}
