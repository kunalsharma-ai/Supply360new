import type { FeatureKey, Permission, Role } from '@s360/contracts';

/** Who is calling, resolved by the session guard. Every service takes its tenant from here, never from input. */
export interface RequestContext {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  userId: string;
  email: string;
  name: string;
  roles: Role[];
  permissions: Permission[];
  /** Features the workspace's plan leaves out (contracts featuresOffFor). */
  featuresOff: FeatureKey[];
  sessionId: string;
  correlationId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx?: RequestContext;
      correlationId?: string;
    }
  }
}
