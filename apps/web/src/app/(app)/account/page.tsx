'use client';
import { ROLE_LABELS, type OidcLink } from '@s360/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, KeyRound, Link2, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { useSession } from '@/components/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/ingestion';

/** One Sampledge account for every Samp application. Nothing at all while the connection is off. */
function SampledgeAccount() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['oidc-link'], queryFn: () => api<OidcLink>('/auth/oidc/link') });
  const [asking, setAsking] = useState(false);
  const act = useMutation({
    mutationFn: (method: 'POST' | 'DELETE') => api('/auth/oidc/link', { method }),
    onSuccess: (_, method) =>
      toast.success(method === 'POST' ? 'Your Sampledge account opens this workspace now' : 'The link is undone'),
    onError: (e) => toast.error(e.message),
    onSettled: () => {
      setAsking(false);
      void qc.invalidateQueries({ queryKey: ['oidc-link'] });
    },
  });
  const s = q.data;
  if (!s?.available && !s?.linked) return null;
  return (
    <Card>
      <CardHeader
        title="Sampledge account"
        description="One account for every Samp application. Your password here keeps working beside it."
      />
      <CardBody>
        {s.linked ? (
          <>
            <p className="flex items-center gap-2.5 font-semibold">
              <CircleCheck className="size-5 shrink-0 text-success" aria-hidden /> Linked
              {s.since && ` since ${fmtDate(s.since)}`}
            </p>
            {s.canUnlink ? (
              <Button className="mt-4" onClick={() => setAsking(true)}>
                <Unlink /> Undo the link
              </Button>
            ) : (
              <p className="mt-3 max-w-prose text-sm text-muted">
                To undo the link, first give this account a password of its own:{' '}
                <Link href="/forgot" className="font-semibold text-accent hover:underline">
                  ask for a link to choose one
                </Link>
                . Without it you could not sign in any more.
              </p>
            )}
          </>
        ) : s.waiting ? (
          <>
            <p className="max-w-prose">
              {s.waiting.email ? (
                <>
                  Link the Sampledge account of <strong className="break-all">{s.waiting.email}</strong> to this
                  workspace account?
                </>
              ) : (
                'Link the Sampledge account you just signed in with to this workspace account?'
              )}
            </p>
            <Button variant="primary" className="mt-4" disabled={act.isPending} onClick={() => act.mutate('POST')}>
              <Link2 /> Link it
            </Button>
          </>
        ) : (
          <Button asChild>
            {/* A plain link: the server sends the browser on to the sign-in page for all applications. */}
            <a href="/api/v1/auth/oidc/start?purpose=link">
              <KeyRound /> Link my Sampledge account
            </a>
          </Button>
        )}
      </CardBody>
      {asking && (
        <Dialog
          open
          onOpenChange={(o) => !o && setAsking(false)}
          title="Undo the link?"
          description="From then on you sign in to this workspace with your e-mail and the password you have here."
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setAsking(false)}>Keep it</Button>
            <Button variant="danger" disabled={act.isPending} onClick={() => act.mutate('DELETE')}>
              Undo the link
            </Button>
          </div>
        </Dialog>
      )}
    </Card>
  );
}

export default function AccountPage() {
  const me = useSession();
  const line = (k: string, v: string) => (
    <div>
      <dt className="text-sm text-muted">{k}</dt>
      <dd className="font-semibold break-words">{v}</dd>
    </div>
  );
  return (
    <>
      <PageHeader title="Your account" description="Who you are in this workspace, and how you sign in." />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title={me.user.name} />
          <CardBody>
            <dl className="grid gap-4 sm:grid-cols-2">
              {line('E-mail', me.user.email)}
              {line('Workspace', me.tenant.name)}
              {line('You are here as', me.roles.map((r) => ROLE_LABELS[r]).join(', '))}
            </dl>
          </CardBody>
        </Card>
        <SampledgeAccount />
      </div>
    </>
  );
}
