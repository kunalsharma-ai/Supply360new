import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  checkSite,
  DEFAULT_SITE,
  ENQUIRY_NAMES,
  EnquiryCreate,
  EnquiryStatus,
  SiteSettings,
  type Enquiry,
  type PublicPlans,
  type SiteAdmin,
  type SiteCheck,
} from '@s360/contracts';
import { settings, siteEnquiries, tenants, withTenant, type Db, type Tx } from '@s360/db';
import { desc, eq, sql } from 'drizzle-orm';
import type { Request } from 'express';
import { notifyHolders } from '../accounts/accounts.service.js';
import { actorOf, AuditService } from '../audit/audit.service.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, Public, RequirePermissions } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config.js';
import { ConsoleCatalogue } from '../console/console.catalogue.js';
import { DB } from '../db/db.module.js';

const KEY = 'site';
/** The contact form is open to everybody, so a flood of messages ends here and not in the list of an admin. */
const MAX_A_DAY = 200;

/**
 * The public website. One workspace runs it (S360_SITE_TENANT): its admins change titles, pictures, redirects and
 * tracking, and read what came in through the contact form. For every other workspace these routes do not exist.
 */
@Controller('site')
export class SiteController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ENV) private readonly env: Env,
    private readonly audit: AuditService,
    private readonly catalogue: ConsoleCatalogue,
  ) {}

  private get address() {
    return (this.env.SITE_URL ?? this.env.WEB_ORIGIN).replace(/\/$/, '');
  }
  private async owner() {
    if (!this.env.S360_SITE_TENANT) return null;
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, this.env.S360_SITE_TENANT)).limit(1);
    return t?.status === 'active' ? t : null;
  }
  private mine(ctx: RequestContext) {
    if (ctx.tenantSlug !== this.env.S360_SITE_TENANT) throw problem.notFound('The website is run by another workspace');
  }
  private async read(tx: Tx): Promise<SiteSettings> {
    const [row] = await tx.select().from(settings).where(eq(settings.key, KEY)).limit(1);
    const r = SiteSettings.safeParse({ ...DEFAULT_SITE, ...(row?.value as object | undefined) });
    return r.success ? r.data : DEFAULT_SITE;
  }

  /** What the website shows. All of it is public on its pages anyway. */
  @Public()
  @Get()
  async public(): Promise<SiteSettings> {
    const t = await this.owner();
    return t ? withTenant(this.db, t.id, (tx) => this.read(tx)) : DEFAULT_SITE;
  }

  /** The plans as set in the Console or the Master Console. Empty while Samp360 DIY is free. */
  @Public()
  @Get('plans')
  @Header('cache-control', 'public, max-age=30')
  plans(): Promise<PublicPlans> {
    return this.catalogue.forWebsite();
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('enquiries')
  @HttpCode(202)
  async enquire(@Body(new ZodPipe(EnquiryCreate)) b: EnquiryCreate, @Req() req: Request) {
    const done = { status: 'received' };
    // Whoever fills in the hidden field is a program. It hears the same as everybody.
    if (b.website) return done;
    const t = await this.owner();
    if (!t) throw problem.notFound('This form is not connected yet');
    return withTenant(this.db, t.id, async (tx) => {
      const [n] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(siteEnquiries)
        .where(sql`${siteEnquiries.createdAt} > now() - interval '1 day'`);
      if (n!.n >= MAX_A_DAY)
        throw problem.conflict('too_many_enquiries', 'Too many messages today. Please try tomorrow.');
      const [r] = await tx
        .insert(siteEnquiries)
        .values({
          tenantId: t.id,
          name: b.name,
          email: b.email,
          company: b.company,
          topic: b.topic,
          message: b.message,
          page: b.page,
        })
        .returning({ id: siteEnquiries.id });
      await notifyHolders(tx, t.id, 'settings.manage', {
        kind: 'site.enquiry',
        title: `${b.name} wrote through the website`,
        body: ENQUIRY_NAMES[b.topic],
        link: '/settings/website?tab=enquiries',
      });
      await this.audit.write(
        tx,
        { tenantId: t.id, userId: null, email: null, correlationId: req.correlationId ?? 'none' },
        { action: 'site.enquiry_received', targetType: 'site_enquiry', targetId: r!.id },
      );
      return done;
    });
  }

  @Get('admin')
  @RequirePermissions('settings.read')
  admin(@Ctx() ctx: RequestContext): Promise<SiteAdmin> {
    if (ctx.tenantSlug !== this.env.S360_SITE_TENANT)
      return Promise.resolve({ runs: false, address: this.address, settings: DEFAULT_SITE });
    return withTenant(this.db, ctx.tenantId, async (tx) => ({
      runs: true,
      address: this.address,
      settings: await this.read(tx),
    }));
  }

  @Put('admin')
  @RequirePermissions('settings.manage')
  save(@Ctx() ctx: RequestContext, @Body(new ZodPipe(SiteSettings)) value: SiteSettings) {
    this.mine(ctx);
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const before = await this.read(tx);
      await tx
        .insert(settings)
        .values({ tenantId: ctx.tenantId, key: KEY, value, updatedBy: ctx.userId })
        .onConflictDoUpdate({
          target: [settings.tenantId, settings.key],
          set: { value, updatedBy: ctx.userId, updatedAt: new Date(), version: sql`${settings.version} + 1` },
        });
      await this.audit.write(tx, actorOf(ctx), {
        action: 'settings.changed',
        targetType: 'settings',
        targetId: KEY,
        details: { before, after: value },
      });
      return value;
    });
  }

  @Get('enquiries')
  @RequirePermissions('settings.manage')
  enquiries(@Ctx() ctx: RequestContext): Promise<{ items: Enquiry[] }> {
    this.mine(ctx);
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const rows = await tx.select().from(siteEnquiries).orderBy(desc(siteEnquiries.createdAt)).limit(500);
      return {
        items: rows.map(({ tenantId: _, createdAt, ...r }) => ({
          ...r,
          topic: r.topic as Enquiry['topic'],
          status: r.status as Enquiry['status'],
          createdAt: createdAt.toISOString(),
        })),
      };
    });
  }

  @Post('enquiries/:id/status')
  @HttpCode(200)
  @RequirePermissions('settings.manage')
  status(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(EnquiryStatus)) b: { status: 'new' | 'answered' },
  ) {
    this.mine(ctx);
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const done = await tx
        .update(siteEnquiries)
        .set({ status: b.status })
        .where(eq(siteEnquiries.id, id))
        .returning({ id: siteEnquiries.id });
      if (!done.length) throw problem.notFound('Enquiry not found');
      return { ok: true };
    });
  }

  /** People may ask to have their message deleted. The log keeps that it was done, not what was in it. */
  @Delete('enquiries/:id')
  @HttpCode(200)
  @RequirePermissions('settings.manage')
  remove(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    this.mine(ctx);
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const done = await tx.delete(siteEnquiries).where(eq(siteEnquiries.id, id)).returning({ id: siteEnquiries.id });
      if (!done.length) throw problem.notFound('Enquiry not found');
      await this.audit.write(tx, actorOf(ctx), {
        action: 'site.enquiry_deleted',
        targetType: 'site_enquiry',
        targetId: id,
      });
      return { ok: true };
    });
  }

  /** Reads the live website the way a search engine does. Its address comes from the server's settings, never from here. */
  @Post('check')
  @HttpCode(200)
  @Throttle({ default: { limit: 4, ttl: 60_000 } })
  @RequirePermissions('settings.manage')
  async check(@Ctx() ctx: RequestContext): Promise<SiteCheck> {
    this.mine(ctx);
    const at = this.address;
    const r = await checkSite(at, async (path) => {
      try {
        const x = await fetch(at + path, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
        const words = /html|xml|text/.test(x.headers.get('content-type') ?? '');
        if (!words) await x.body?.cancel();
        return { status: x.status, body: words ? (await x.text()).slice(0, 2_000_000) : '' };
      } catch {
        return { status: 599, body: '' };
      }
    });
    if (!r.pages) throw problem.conflict('site_unreachable', `The website at ${at} did not answer`);
    return r;
  }
}
