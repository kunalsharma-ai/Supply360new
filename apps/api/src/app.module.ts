import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AudienceController } from './audience/audience.controller.js';
import { AudienceService } from './audience/audience.service.js';
import { QuotasController } from './audience/quotas.controller.js';
import { DeliveryEventsController, DeliveryEventsService } from './audience/delivery-events.js';
import { AutopilotController } from './autopilot/autopilot.controller.js';
import { AutopilotService } from './autopilot/autopilot.service.js';
import { AuditController } from './audit/audit.controller.js';
import { AuditService } from './audit/audit.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthService } from './auth/auth.service.js';
import { SessionGuard } from './auth/session.guard.js';
import { ProblemFilter } from './common/problem.filter.js';
import { ENV, type Env } from './config.js';
import { DbModule } from './db/db.module.js';
import { IngestionService } from './ingestion/ingestion.service.js';
import { SourcePoller } from './ingestion/poller.js';
import { ProjectsController } from './ingestion/projects.controller.js';
import { RedirectController } from './ingestion/redirect.controller.js';
import { SourcesController } from './ingestion/sources.controller.js';
import { SampCodeWebhookController, WebhookController } from './ingestion/webhook.controller.js';
import { ExecutionController } from './execution/execution.controller.js';
import { ExecutionService } from './execution/execution.service.js';
import { FollowUpService } from './execution/follow-up.service.js';
import { SurveyQuestionsController, SurveyQuestionsService } from './questions/survey-questions.js';
import { RouterController } from './execution/router.controller.js';
import { DispatchScheduler } from './execution/scheduler.js';
import { FieldworkController } from './fieldwork/fieldwork.controller.js';
import { FieldworkService } from './fieldwork/fieldwork.service.js';
import { RecontactService } from './fieldwork/recontact.service.js';
import { S2sController } from './fieldwork/s2s.controller.js';
import { HealthController } from './health/health.controller.js';
import { NotificationsController } from './notifications/notifications.controller.js';
import { OpenApiController } from './openapi.js';
import { MetricsController } from './metrics.js';
import { SettingsController } from './settings/settings.controller.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';

import { SampIntelController, SampIntelService } from './sampintel/sampintel.js';
import { IntelligenceController } from './intelligence/intelligence.controller.js';
import { IntelligenceService } from './intelligence/intelligence.service.js';
import { ReportsController } from './reports/reports.controller.js';
import { ReportsService } from './reports/reports.service.js';
import { CopilotController } from './copilot/copilot.controller.js';
import { CopilotService } from './copilot/copilot.service.js';
import { CopilotAiService } from './copilot/ai/copilot-ai.service.js';
import { SetupController } from './setup/setup.controller.js';
import { AlertsController } from './alerts/alerts.controller.js';
import { AlertsService } from './alerts/alerts.service.js';
import { SetupService } from './setup/setup.service.js';
import { SampleRequestsController } from './marketplace/sample-requests.controller.js';
import { SampleRequestsService } from './marketplace/sample-requests.service.js';
import { QuickController } from './quick/quick.controller.js';
import { QuickService } from './quick/quick.service.js';
import { SendController } from './sending/send.controller.js';
import { SendingController } from './sending/sending.controller.js';
import { AccountsController } from './accounts/accounts.controller.js';
import { AccountsService } from './accounts/accounts.service.js';
import { SiteController } from './site/site.controller.js';
import { SupportController } from './support/support.controller.js';
import { SendService } from './sending/send.service.js';
import { SendingService } from './sending/sending.service.js';
import { ConsoleAdminService } from './console/console.admin.js';
import { ConsoleAuth } from './console/console.auth.js';
import { ConsoleAuthController, ConsoleController } from './console/console.controller.js';
import { ConsoleMail } from './console/console.mail.js';
import { ConsoleCatalogue } from './console/console.catalogue.js';
import { ConsolePrices, PricesController } from './console/console.prices.js';
import { ConsoleTrial } from './console/console.trial.js';
import { ConsoleTickets, TeamSupportController } from './console/console.tickets.js';
import { ConsoleWorkspaces } from './console/console.workspaces.js';
import { OidcController, OidcLinkController, OidcLogoutController } from './oidc/oidc.controller.js';
import { OidcIdentities } from './oidc/oidc.identities.js';
import { OidcConnection } from './oidc/oidc.settings.js';
import { OidcSignIn } from './oidc/oidc.signin.js';
import { MasterController } from './master/master.controller.js';
import { MasterService } from './master/master.service.js';
import { GreetingsController } from './greetings/greetings.controller.js';

@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        ThrottlerModule.forRoot([
          { name: 'default', ttl: 60_000, limit: env.NODE_ENV === 'test' ? 10_000 : env.API_RATE_LIMIT },
        ]),
        { module: DbModule, providers: [{ provide: ENV, useValue: env }], exports: [ENV] },
      ],
      providers: [
        SampleRequestsService,
        SampIntelService,
        IntelligenceService,
        ReportsService,
        CopilotService,
        CopilotAiService,
        SetupService,
        QuickService,
        SendService,
        SendingService,
        AccountsService,
        AlertsService,
        { provide: ENV, useValue: env },
        AuditService,
        AuthService,
        UsersService,
        IngestionService,
        AudienceService,
        SourcePoller,
        ExecutionService,
        FollowUpService,
        SurveyQuestionsService,
        DispatchScheduler,
        FieldworkService,
        RecontactService,
        DeliveryEventsService,
        AutopilotService,
        ConsoleAuth,
        OidcConnection,
        OidcSignIn,
        OidcIdentities,
        ConsoleMail,
        ConsoleTrial,
        ConsolePrices,
        ConsoleCatalogue,
        ConsoleWorkspaces,
        ConsoleTickets,
        ConsoleAdminService,
        MasterService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_FILTER, useClass: ProblemFilter },
      ],
      exports: [ENV],
      controllers: [
        SampleRequestsController,
        SurveyQuestionsController,
        SampIntelController,
        IntelligenceController,
        ReportsController,
        CopilotController,
        SetupController,
        QuickController,
        SendController,
        SendingController,
        AccountsController,
        SupportController,
        PricesController,
        SiteController,
        GreetingsController,
        AlertsController,
        HealthController,
        MetricsController,
        OpenApiController,
        AuthController,
        UsersController,
        AuditController,
        SettingsController,
        NotificationsController,
        SourcesController,
        WebhookController,
        SampCodeWebhookController,
        ProjectsController,
        RedirectController,
        AudienceController,
        QuotasController,
        ExecutionController,
        RouterController,
        FieldworkController,
        S2sController,
        DeliveryEventsController,
        AutopilotController,
        OidcLinkController,
        OidcLogoutController,
        OidcController,
        ConsoleAuthController,
        ConsoleController,
        TeamSupportController,
        MasterController,
      ],
    };
  }
}
