import { Controller, Get, Inject, Param, Query, Res } from '@nestjs/common';
import { outcomeFromSlug, outcomeSlug } from '@s360/contracts';
import { invitations, projects, redirectHits, tenants, withTenant, type Db } from '@s360/db';
import { and, eq } from 'drizzle-orm';
import type { Response } from 'express';
import { Public } from '../common/decorators.js';
import { ENV, type Env } from '../config.js';
import { DB } from '../db/db.module.js';
import { TokenSigner } from '../execution/token.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9_-]{6,128}$/;

export const redirectPath = (tenantSlug: string, projectId: string, slug: string) =>
  `/api/v1/r/${tenantSlug}/${projectId}/${slug}?uid={respondent_uid}`;

/**
 * SampCode keeps a vendor's end links on its Companies page, once for all surveys, so these name no project: the
 * respondent's own reference leads to it. SampCode fills [UID].
 */
export const sampCodeRedirectPath = (tenantSlug: string, slug: string) =>
  `/api/v1/r/${tenantSlug}/sampcode/${slug}?uid=[UID]`;

/**
 * Where SampTrek sends respondents at the end of a survey (its vendor redirect URLs, one per outcome status).
 * Records the arrival as unverified (the signed S2S callback confirms it in Phase 5) and always lands on Samp360 DIY's
 * own thank-you page: the destination never comes from the query string, so this cannot be an open redirect, and
 * an unknown tenant or project gives the same response, so it reveals nothing.
 */
@Controller('r')
export class RedirectController {
  private readonly signer: TokenSigner;
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
  ) {
    this.signer = new TokenSigner(env.PARTICIPATION_TOKEN_SECRET ?? env.SESSION_SECRET);
  }

  @Get(':tenant/:project/:outcome')
  @Public()
  async land(
    @Param('tenant') tenant: string,
    @Param('project') projectId: string,
    @Param('outcome') slug: string,
    @Query('uid') uid: string | undefined,
    @Res() res: Response,
  ) {
    const outcome = outcomeFromSlug(slug);
    const done = `${this.env.WEB_ORIGIN}/done/${outcome ? outcomeSlug(outcome) : 'finished'}`;
    res.setHeader('cache-control', 'no-store');
    res.setHeader('referrer-policy', 'no-referrer');
    const invitation = /^sampc(ode|loud)$/.test(projectId) && uid ? this.signer.verify(uid) : null;
    if (outcome && (invitation || UUID.test(projectId)) && /^[a-z0-9-]{2,63}$/.test(tenant)) {
      const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, tenant)).limit(1);
      if (t?.status === 'active') {
        await withTenant(this.db, t.id, async (tx) => {
          const [p] = invitation
            ? await tx
                .select({ id: projects.id })
                .from(invitations)
                .innerJoin(projects, eq(projects.id, invitations.projectId))
                .where(and(eq(invitations.id, invitation), eq(projects.source, 'sampcode')))
            : await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).limit(1);
          if (p) {
            await tx.insert(redirectHits).values({
              tenantId: t.id,
              projectId: p.id,
              outcome,
              respondentRef: uid && REF.test(uid) ? uid : null,
            });
          }
        });
      }
    }
    res.redirect(302, done);
  }
}
