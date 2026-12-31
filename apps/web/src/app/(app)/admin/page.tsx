'use client';
import { PageHeader } from '@/components/page-header';
import { useCan, useSession } from '@/components/session';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { NoPermission } from '@/components/ui/states';

export default function SuperAdminPage() {
  const can = useCan('tenants.manage');
  const me = useSession();
  if (!can) return <NoPermission permission="tenants.manage" />;
  return (
    <>
      <PageHeader
        title="Platform admin"
        description="Details of this workspace, and how a new one is made. Nobody can look into another workspace from here."
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="This workspace" />
          <CardBody>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="stat">
                <dt className="text-xs text-muted">Name</dt>
                <dd className="mt-1 font-bold">{me.tenant.name}</dd>
              </div>
              <div className="stat">
                <dt className="text-xs text-muted">Workspace ID to sign in with</dt>
                <dd className="mt-1 font-mono font-bold">{me.tenant.slug}</dd>
              </div>
              <div className="stat sm:col-span-2">
                <dt className="text-xs text-muted">Internal ID, for support</dt>
                <dd className="mt-1 font-mono text-xs break-all">{me.tenant.id}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Make a new workspace" description="A developer runs this on the server." />
          <CardBody>
            <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-relaxed text-muted">{`S360_ADMIN_PASSWORD=… pnpm --filter @s360/api tenant:create \\
  --slug acme --name "Acme Research" \\
  --admin-email admin@acme.example --admin-name "Admin Name"`}</pre>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
