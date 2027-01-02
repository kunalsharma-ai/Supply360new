import {
  Controller,
  Get,
  HttpCode,
  HttpException,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Body } from '@nestjs/common';
import { SurveyQuestionAnswer, SurveyQuestionNote } from '@s360/contracts';
import { audienceConnections, invitations, projects, surveyQuestions, withTenant, type Db } from '@s360/db';
import { and, desc, eq, isNull, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { actorOf, AuditService } from '../audit/audit.service.js';
import { AudienceService } from '../audience/audience.service.js';
import type { LiveMadp } from '../audience/madp/live.js';
import { AudienceError } from '../audience/madp/source.js';
import type { RequestContext } from '../common/context.js';
import { Ctx, RequirePermissions, NeedsFeature } from '../common/decorators.js';
import { problem } from '../common/problem.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { DB } from '../db/db.module.js';
import { memberCode } from '../common/member-code.js';

const ListQuery = z.object({
  status: z.enum(['new', 'client_told', 'answered', 'open']).optional(),
  project: z.uuid().optional(),
});
type ListQuery = z.infer<typeof ListQuery>;

/**
 * Members' questions about a survey (Kunal, 29 Dec 2026). They arrive from MADP with the delivery reports, without the
 * member's name, e-mail or phone. A person tells the client (and notes what was said), then answers; MADP keeps the
 * answer as a draft reply that its support team sends to the member.
 */
@Injectable()
export class SurveyQuestionsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly audit: AuditService,
    private readonly audience: AudienceService,
  ) {}

  list(ctx: RequestContext, q: ListQuery) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const where: SQL[] = [];
      if (q.status === 'open') where.push(isNull(surveyQuestions.answeredAt));
      else if (q.status) where.push(eq(surveyQuestions.status, q.status));
      if (q.project) where.push(eq(surveyQuestions.projectId, q.project));
      const rows = await tx
        .select({
          q: surveyQuestions,
          projectCode: projects.projectCode,
          projectName: projects.name,
          ref: invitations.ref,
        })
        .from(surveyQuestions)
        .leftJoin(projects, eq(projects.id, surveyQuestions.projectId))
        .leftJoin(invitations, eq(invitations.id, surveyQuestions.invitationId))
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(surveyQuestions.askedAt))
        .limit(200);
      const counts = await tx.select({ status: surveyQuestions.status }).from(surveyQuestions);
      return {
        counts: {
          new: counts.filter((c) => c.status === 'new').length,
          client_told: counts.filter((c) => c.status === 'client_told').length,
          answered: counts.filter((c) => c.status === 'answered').length,
        },
        items: rows.map(({ q: r, projectCode, projectName, ref }) => ({
          id: r.id,
          project: r.projectId ? { id: r.projectId, projectCode, name: projectName } : null,
          countryCode: r.countryCode,
          panel: r.panel,
          code: ref ? memberCode(r.panel, ref) : null,
          question: r.question,
          askedAt: r.askedAt.toISOString(),
          status: r.status,
          clientNote: r.clientNote,
          clientToldAt: r.clientToldAt?.toISOString() ?? null,
          answer: r.answer,
          answeredAt: r.answeredAt?.toISOString() ?? null,
        })),
      };
    });
  }

  private async one(tx: Parameters<Parameters<Db['transaction']>[0]>[0], id: string) {
    const [r] = await tx.select().from(surveyQuestions).where(eq(surveyQuestions.id, id)).for('update');
    if (!r) throw problem.notFound('No such question');
    return r;
  }

  /** The client was told: what was said, so the team knows. */
  noteClient(ctx: RequestContext, id: string, b: SurveyQuestionNote) {
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      const r = await this.one(tx, id);
      await tx
        .update(surveyQuestions)
        .set({
          clientNote: b.clientNote,
          clientToldBy: ctx.userId,
          clientToldAt: new Date(),
          status: r.status === 'answered' ? 'answered' : 'client_told',
        })
        .where(eq(surveyQuestions.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'survey_question.client_told',
        targetType: 'survey_question',
        targetId: id,
        details: { projectId: r.projectId },
      });
      return { id, status: r.status === 'answered' ? 'answered' : 'client_told' };
    });
  }

  /** The answer goes to MADP, which keeps it as a draft reply for its support team to send to the member. */
  async answer(ctx: RequestContext, id: string, b: SurveyQuestionAnswer) {
    const { r, conn } = await withTenant(this.db, ctx.tenantId, async (tx) => {
      const r = await this.one(tx, id);
      const [conn] = await tx.select().from(audienceConnections).where(eq(audienceConnections.id, r.connectionId));
      return { r, conn };
    });
    if (!conn?.enabled) throw problem.conflict('no_madp', 'The MADP connection this question came from is off');
    try {
      await (this.audience.sourceFor(conn) as LiveMadp).answerQuestion(r.madpQuestionId, b.answer);
    } catch (e) {
      if (e instanceof AudienceError) throw problem.conflict('madp', `MADP did not take the answer: ${e.message}`);
      if (e instanceof HttpException) throw e;
      throw e;
    }
    return withTenant(this.db, ctx.tenantId, async (tx) => {
      await tx
        .update(surveyQuestions)
        .set({ answer: b.answer, answeredBy: ctx.userId, answeredAt: new Date(), status: 'answered' })
        .where(eq(surveyQuestions.id, id));
      await this.audit.write(tx, actorOf(ctx), {
        action: 'survey_question.answered',
        targetType: 'survey_question',
        targetId: id,
        details: { projectId: r.projectId },
      });
      return { id, status: 'answered', madp: 'draft_for_agent' };
    });
  }
}

@Controller('survey-questions')
@NeedsFeature('member_questions')
export class SurveyQuestionsController {
  constructor(private readonly svc: SurveyQuestionsService) {}

  @Get()
  @RequirePermissions('projects.read')
  list(@Ctx() ctx: RequestContext, @Query(new ZodPipe(ListQuery)) q: ListQuery) {
    return this.svc.list(ctx, q);
  }

  @Put(':id/client')
  @RequirePermissions('invitations.dispatch')
  note(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SurveyQuestionNote)) b: SurveyQuestionNote,
  ) {
    return this.svc.noteClient(ctx, id, b);
  }

  @Post(':id/answer')
  @HttpCode(200)
  @RequirePermissions('invitations.dispatch')
  answer(
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SurveyQuestionAnswer)) b: SurveyQuestionAnswer,
  ) {
    return this.svc.answer(ctx, id, b);
  }
}
