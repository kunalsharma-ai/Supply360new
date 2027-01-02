import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import { MailSave, MailTest, TrialSave, TrialStart } from '@s360/contracts';
import { z } from 'zod';
import { SignedInbound } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { ENV, type Env } from '../config.js';
import { ConsoleAuth } from '../console/console.auth.js';
import { Admin, type ConsoleContext } from '../console/console.common.js';
import { ConsoleMail } from '../console/console.mail.js';
import { ConsoleTrial } from '../console/console.trial.js';
import { offered } from './commands.js';
import { CommandRequest, CONNECTION_SCOPE, LISTS, manifest } from './manifest.js';
import { MasterGuard, NeedsScope, OF_THE_COMMAND } from './master.guard.js';
import { MasterService } from './master.service.js';

const ListQuery = z.object({
  q: z.string().trim().max(200).optional(),
  after: z.string().max(500).optional(),
  parent: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const LaunchRequest = z.object({ admin: z.string().min(1).max(200) });

/** The connection to the Master Samp Console (docs/console.md). Off unless MASTER_CONSOLE_KEYS is set. */
@Controller('master/v1')
@SignedInbound()
@UseGuards(MasterGuard)
export class MasterController {
  constructor(
    private readonly master: MasterService,
    private readonly mail: ConsoleMail,
    private readonly auth: ConsoleAuth,
    private readonly trial: ConsoleTrial,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get('manifest')
  @NeedsScope(CONNECTION_SCOPE)
  manifest() {
    return manifest(this.env.NODE_ENV, process.env.S360_VERSION || '0.1.0', offered);
  }
  @Get('health')
  @NeedsScope(CONNECTION_SCOPE)
  health() {
    return this.master.health();
  }
  @Get('stats')
  @NeedsScope('stats.read')
  stats() {
    return this.master.stats();
  }

  @Get('email')
  @NeedsScope('email.read')
  email() {
    return this.mail.status();
  }
  @Post('email')
  @HttpCode(200)
  @NeedsScope('email.write')
  async emailSave(@Admin() a: ConsoleContext, @Body() body: unknown) {
    const b = MailSave.safeParse(body);
    if (b.success) return this.mail.save(a, b.data);
    const fields = Object.fromEntries(
      b.error.issues.filter((i) => i.path[0] === 'settings').map((i) => [String(i.path[1] ?? 'host'), i.message]),
    );
    return { outcome: 'refused', message: 'Some entries do not fit', fields, status: await this.mail.status() };
  }
  @Post('email/test')
  @HttpCode(200)
  @NeedsScope('email.write')
  emailTest(@Admin() a: ConsoleContext, @Body(new ZodPipe(MailTest)) b: { to: string }) {
    return this.mail.test(a, b.to);
  }

  @Get('trial')
  @NeedsScope('trial.read')
  trialStatus() {
    return this.trial.status();
  }
  @Post('trial')
  @HttpCode(200)
  @NeedsScope('trial.write')
  async trialSave(@Admin() a: ConsoleContext, @Body() body: unknown) {
    const b = TrialSave.safeParse(body);
    if (b.success) return this.trial.save(a, b.data);
    // The entry itself: days, plan, or the key of a feature or limit.
    const fields = Object.fromEntries(
      b.error.issues
        .filter((i) => i.path[0] === 'settings')
        .map((i) => [String(i.path[2] ?? i.path[1] ?? 'days'), i.message]),
    );
    return { outcome: 'refused', message: 'Some entries do not fit', fields, status: await this.trial.status() };
  }
  @Post('trial/start')
  @HttpCode(200)
  @NeedsScope('trial.start')
  trialStart(@Admin() a: ConsoleContext, @Body(new ZodPipe(TrialStart)) b: TrialStart) {
    return this.master.startTrial(a, b);
  }

  /** One sign-in: an address that opens the Console as the admin a Master Owner linked. The code stands after the #. */
  @Post('launch')
  @HttpCode(200)
  @NeedsScope('console.open')
  async launch(@Admin() a: ConsoleContext, @Body(new ZodPipe(LaunchRequest)) b: { admin: string }) {
    const r = await this.auth.launch(a, b.admin);
    return 'code' in r
      ? { outcome: 'ready', url: `${new URL(this.env.WEB_ORIGIN).origin}/console/open#${r.code}` }
      : { outcome: 'refused', message: r.refused };
  }

  @Post('commands')
  @HttpCode(200)
  @NeedsScope(OF_THE_COMMAND)
  command(@Admin() a: ConsoleContext, @Body(new ZodPipe(CommandRequest)) b: CommandRequest) {
    return this.master.command(a, b);
  }

  @Get(':list')
  list(@Param('list') name: string, @Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    const list = LISTS.find((l) => l.resource === name);
    if (!list) throw problem.notFound();
    if (!!list.parent !== !!q.parent) throw problem.badRequest('parent', 'This list belongs to a record');
    return this.master.list(list.resource, q);
  }
  @Get(':list/:id')
  details(@Param('list') name: string, @Param('id') id: string) {
    const list = LISTS.find((l) => l.resource === name);
    if (!list?.details) throw problem.notFound();
    return this.master.details(list.resource, id);
  }
}
