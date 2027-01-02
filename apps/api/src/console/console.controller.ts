import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ConsoleAdminCreate,
  ConsoleAdminUpdate,
  ConsoleCode,
  ConsoleLogin,
  ConsoleSetPassword,
  ConsoleSettings,
  ConsoleTicketMessage,
  ConsoleTicketUpdate,
  ConsoleUserStatus,
  EnquiryStatus,
  Feature,
  MailSave,
  MailTest,
  OidcSave,
  PriceAnswer,
  PriceRefusal,
  PlanInput,
  PlanStatus,
  SubscriptionInput,
  TrialSave,
  WorkspaceCreate,
  WorkspaceRename,
  WorkspaceStatus,
  type ConsoleMe,
  type ConsoleSettingsKey,
} from '@s360/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Public } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { OidcConnection } from '../oidc/oidc.settings.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, limits, type Env } from '../config.js';
import { ConsoleAdminService } from './console.admin.js';
import { clientOf, CONSOLE_COOKIE, CONSOLE_COOKIE_PATH, ConsoleAuth, ConsoleGuard, ConsoleOn } from './console.auth.js';
import { Admin, CONSOLE_CODE_OWED, ConsoleCan, type ConsoleContext } from './console.common.js';
import { ConsoleMail } from './console.mail.js';
import { ConsolePrices } from './console.prices.js';
import { ConsoleTrial } from './console.trial.js';
import { ConsoleTickets } from './console.tickets.js';
import { ConsoleWorkspaces } from './console.workspaces.js';

const text = z.string().trim().max(200).optional();
const PageQuery = z.object({
  q: text,
  status: z.enum(['open', 'done']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
type PageQuery = z.infer<typeof PageQuery>;
const LogQuery = z.object({
  q: text,
  cursor: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
const PriceQuery = PageQuery.omit({ status: true }).extend({
  show: z.enum(['asked', 'priced', 'confirmed', 'done']).optional(),
});
const PlanOrder = z.object({ ids: z.array(z.uuid()).max(200) });
const ResetCode = z.object({ resetCode: z.boolean().default(false) });
/** Any text is taken, so that every bad code gets the same answer. */
const LaunchCode = z.object({ code: z.string().max(200) });
const OnOff = z.object({ on: z.boolean() });
const CodeOwed = () => SetMetadata(CONSOLE_CODE_OWED, true);
const signIn = () => Throttle({ default: { limit: () => limits.login, ttl: 60_000 } });

/** Signing in to the Console. `Public` is for SessionGuard only: it knows workspaces, and this is above them. */
@Controller('console/auth')
@Public()
export class ConsoleAuthController {
  constructor(
    private readonly auth: ConsoleAuth,
    private readonly admin: ConsoleAdminService,
    @Inject(ENV) private readonly env: Env,
  ) {}
  private cookie(res: Response, i: { token: string; maxAgeSeconds: number }) {
    res.cookie(CONSOLE_COOKIE, i.token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.env.COOKIE_SECURE,
      path: CONSOLE_COOKIE_PATH,
      maxAge: i.maxAgeSeconds * 1000,
    });
  }

  @Post('login')
  @HttpCode(200)
  @signIn()
  @UseGuards(ConsoleOn)
  async login(
    @Body(new ZodPipe(ConsoleLogin)) b: ConsoleLogin,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { response, issued } = await this.auth.login(b, clientOf(req));
    this.cookie(res, issued);
    return response;
  }
  @Post('code')
  @HttpCode(200)
  @signIn()
  @CodeOwed()
  @UseGuards(ConsoleGuard)
  async code(
    @Admin() a: ConsoleContext,
    @Body(new ZodPipe(ConsoleCode)) b: { code: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    this.cookie(res, await this.auth.code(a, b.code));
    return { stage: 'session' as const };
  }
  @Post('set-password')
  @HttpCode(204)
  @signIn()
  @UseGuards(ConsoleOn)
  setPassword(@Body(new ZodPipe(ConsoleSetPassword)) b: ConsoleSetPassword, @Req() req: Request) {
    return this.auth.setPassword(b, clientOf(req));
  }
  /** From the Master Console, already signed in there. */
  @Post('open')
  @HttpCode(204)
  @signIn()
  @UseGuards(ConsoleOn)
  async open(
    @Body(new ZodPipe(LaunchCode)) b: { code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.cookie(res, await this.auth.open(b.code, clientOf(req)));
  }
  @Post('logout')
  @HttpCode(204)
  @CodeOwed()
  @UseGuards(ConsoleGuard)
  async logout(@Admin() a: ConsoleContext, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(a);
    res.clearCookie(CONSOLE_COOKIE, { path: CONSOLE_COOKIE_PATH });
  }
  @Get('me')
  @UseGuards(ConsoleGuard)
  me(@Admin() a: ConsoleContext): Promise<ConsoleMe> {
    return this.admin.me(a);
  }
}

@Controller('console')
@Public()
@UseGuards(ConsoleGuard)
export class ConsoleController {
  constructor(
    private readonly work: ConsoleWorkspaces,
    private readonly tickets: ConsoleTickets,
    private readonly admin: ConsoleAdminService,
    private readonly mail: ConsoleMail,
    private readonly oidc: OidcConnection,
    private readonly trial: ConsoleTrial,
    private readonly prices: ConsolePrices,
  ) {}

  @Get('overview')
  @ConsoleCan('workspaces.read')
  overview() {
    return this.admin.overview();
  }

  // workspaces
  @Get('workspaces')
  @ConsoleCan('workspaces.read')
  async list() {
    return {
      items: await this.work.list(),
      endingSoonDays: (await this.admin.settings()).subscriptions.endingSoonDays,
    };
  }
  @Get('workspaces/:id')
  @ConsoleCan('workspaces.read')
  workspace(@Admin() a: ConsoleContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.work.detail(id, a.permissions.includes('users.read'), a.permissions.includes('audit.read'));
  }
  @Post('workspaces')
  @ConsoleCan('workspaces.manage')
  create(@Admin() a: ConsoleContext, @Body(new ZodPipe(WorkspaceCreate)) b: WorkspaceCreate) {
    return this.work.create(a, b);
  }
  @Post('workspaces/:id/invite')
  @HttpCode(200)
  @ConsoleCan('workspaces.manage')
  invite(@Admin() a: ConsoleContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.work.inviteAgain(a, id);
  }
  @Patch('workspaces/:id')
  @HttpCode(204)
  @ConsoleCan('workspaces.manage')
  rename(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(WorkspaceRename)) b: { name: string },
  ) {
    return this.work.rename(a, id, b.name);
  }
  @Post('workspaces/:id/status')
  @HttpCode(204)
  @ConsoleCan('workspaces.manage')
  status(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(WorkspaceStatus)) b: z.infer<typeof WorkspaceStatus>,
  ) {
    return this.work.setStatus(a, id, b.status, b.reason);
  }
  @Post('workspaces/:id/subscription/preview')
  @HttpCode(200)
  @ConsoleCan('workspaces.manage')
  preview(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(SubscriptionInput)) b: SubscriptionInput) {
    return this.work.impact(id, b);
  }
  @Put('workspaces/:id/subscription')
  @HttpCode(204)
  @ConsoleCan('workspaces.manage')
  subscription(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SubscriptionInput)) b: SubscriptionInput,
  ) {
    return this.work.setSubscription(a, id, b);
  }

  // people
  @Get('users')
  @ConsoleCan('users.read')
  users(@Query(new ZodPipe(PageQuery)) q: PageQuery) {
    return this.work.people(q);
  }
  @Post('users/:id/status')
  @HttpCode(204)
  @ConsoleCan('users.manage')
  userStatus(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ConsoleUserStatus)) b: z.infer<typeof ConsoleUserStatus>,
  ) {
    return this.work.setUserStatus(a, id, b.status, b.reason);
  }
  @Post('users/:id/password-link')
  @ConsoleCan('users.manage')
  userLink(@Admin() a: ConsoleContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.work.passwordLink(a, id);
  }

  // plans and features
  @Get('plans')
  @ConsoleCan('plans.read')
  async plans() {
    return { items: await this.work.plans() };
  }
  @Post('plans')
  @ConsoleCan('plans.manage')
  createPlan(@Admin() a: ConsoleContext, @Body(new ZodPipe(PlanInput)) b: PlanInput) {
    return this.work.createPlan(a, b);
  }
  @Put('plans/:id')
  @ConsoleCan('plans.manage')
  updatePlan(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PlanInput)) b: PlanInput,
  ) {
    return this.work.updatePlan(a, id, b);
  }
  @Post('plans/:id/status')
  @HttpCode(204)
  @ConsoleCan('plans.manage')
  planStatus(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PlanStatus)) b: z.infer<typeof PlanStatus>,
  ) {
    return this.work.setPlanStatus(a, id, b.status);
  }
  @Put('plans-order')
  @HttpCode(204)
  @ConsoleCan('plans.manage')
  planOrder(@Admin() a: ConsoleContext, @Body(new ZodPipe(PlanOrder)) b: { ids: string[] }) {
    return this.work.orderPlans(a, b.ids);
  }
  @Get('features')
  @ConsoleCan('plans.read')
  async features() {
    return { items: await this.work.features() };
  }
  @Put('features/:key')
  @HttpCode(204)
  @ConsoleCan('features.manage')
  feature(
    @Admin() a: ConsoleContext,
    @Param('key', new ZodPipe(Feature)) key: z.infer<typeof Feature>,
    @Body(new ZodPipe(OnOff)) b: { on: boolean },
  ) {
    return this.work.setFeature(a, key, b.on);
  }

  // prices for single projects
  @Get('prices')
  @ConsoleCan('prices.read')
  priceList(@Query(new ZodPipe(PriceQuery)) q: z.infer<typeof PriceQuery>) {
    return this.prices.list(q);
  }
  @Post('prices/:id/answer')
  @HttpCode(204)
  @ConsoleCan('prices.manage')
  priceAnswer(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PriceAnswer)) b: PriceAnswer,
  ) {
    return this.prices.answer(a, id, b);
  }
  @Post('prices/:id/refusal')
  @HttpCode(204)
  @ConsoleCan('prices.manage')
  priceRefuse(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PriceRefusal)) b: { note: string },
  ) {
    return this.prices.refuse(a, id, b.note);
  }
  @Post('prices/:id/launched')
  @HttpCode(204)
  @ConsoleCan('prices.manage')
  priceLaunched(@Admin() a: ConsoleContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.prices.launched(a, id);
  }

  // tickets
  @Get('tickets')
  @ConsoleCan('tickets.read')
  ticketList(@Query(new ZodPipe(PageQuery)) q: PageQuery) {
    return this.tickets.list(q);
  }
  @Get('tickets/helpers')
  @ConsoleCan('tickets.read')
  async helpers() {
    return { items: await this.tickets.helpers() };
  }
  @Get('tickets/:id')
  @ConsoleCan('tickets.read')
  ticket(@Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.detail(id);
  }
  @Patch('tickets/:id')
  @HttpCode(204)
  @ConsoleCan('tickets.manage')
  ticketUpdate(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ConsoleTicketUpdate)) b: ConsoleTicketUpdate,
  ) {
    return this.tickets.update(a, id, b);
  }
  @Post('tickets/:id/messages')
  @HttpCode(204)
  @ConsoleCan('tickets.manage')
  ticketWrite(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ConsoleTicketMessage)) b: z.infer<typeof ConsoleTicketMessage>,
  ) {
    return this.tickets.write(a, id, b.message, b.internal);
  }

  // enquiries
  @Get('enquiries')
  @ConsoleCan('enquiries.read')
  enquiries(@Query(new ZodPipe(PageQuery)) q: PageQuery) {
    return this.admin.enquiries(q);
  }
  @Post('enquiries/:id/status')
  @HttpCode(204)
  @ConsoleCan('enquiries.manage')
  enquiry(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(EnquiryStatus)) b: z.infer<typeof EnquiryStatus>,
  ) {
    return this.admin.setEnquiry(a, id, b.status);
  }

  // Console admins
  @Get('admins')
  @ConsoleCan('admins.read')
  async admins() {
    return { items: await this.admin.admins() };
  }
  @Post('admins')
  @ConsoleCan('admins.manage')
  adminCreate(@Admin() a: ConsoleContext, @Body(new ZodPipe(ConsoleAdminCreate)) b: ConsoleAdminCreate) {
    return this.admin.invite(a, b);
  }
  @Patch('admins/:id')
  @HttpCode(204)
  @ConsoleCan('admins.manage')
  adminUpdate(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ConsoleAdminUpdate)) b: ConsoleAdminUpdate,
  ) {
    return this.admin.update(a, id, b);
  }
  @Post('admins/:id/password-link')
  @ConsoleCan('admins.manage')
  adminLink(
    @Admin() a: ConsoleContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ResetCode)) b: { resetCode: boolean },
  ) {
    return this.admin.link(a, id, b.resetCode);
  }

  // settings and mail
  @Get('settings')
  @ConsoleCan('settings.manage')
  settings() {
    return this.admin.settings();
  }
  @Put('settings/:key')
  @ConsoleCan('settings.manage')
  saveSettings(@Admin() a: ConsoleContext, @Param('key') key: string, @Body() body: unknown) {
    if (!Object.hasOwn(ConsoleSettings.shape, key)) throw problem.notFound('No such setting');
    const k = key as ConsoleSettingsKey;
    return this.admin.saveSettings(a, k, new ZodPipe(ConsoleSettings.shape[k]).transform(body) as never);
  }
  @Get('mail')
  @ConsoleCan('settings.manage')
  mailStatus() {
    return this.mail.status();
  }
  @Put('mail')
  @ConsoleCan('settings.manage')
  mailSave(@Admin() a: ConsoleContext, @Body(new ZodPipe(MailSave)) b: MailSave) {
    return this.mail.save(a, b);
  }
  @Post('mail/test')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ConsoleCan('settings.manage')
  mailTest(@Admin() a: ConsoleContext, @Body(new ZodPipe(MailTest)) b: { to: string }) {
    return this.mail.test(a, b.to);
  }

  @Get('oidc')
  @ConsoleCan('settings.manage')
  oidcStatus() {
    return this.oidc.status();
  }
  @Put('oidc')
  @ConsoleCan('settings.manage')
  oidcSave(@Admin() a: ConsoleContext, @Body(new ZodPipe(OidcSave)) b: OidcSave) {
    return this.oidc.save(a, b);
  }
  @Post('oidc/test')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @ConsoleCan('settings.manage')
  oidcTest(@Admin() a: ConsoleContext) {
    return this.oidc.test(a);
  }

  @Get('trial')
  @ConsoleCan('settings.manage')
  trialStatus() {
    return this.trial.status();
  }
  @Put('trial')
  @ConsoleCan('settings.manage')
  trialSave(@Admin() a: ConsoleContext, @Body(new ZodPipe(TrialSave)) b: TrialSave) {
    return this.trial.save(a, b);
  }

  @Get('audit')
  @ConsoleCan('audit.read')
  audit(@Query(new ZodPipe(LogQuery)) q: z.infer<typeof LogQuery>) {
    return this.work.auditLog(q);
  }
}
