'use client';
import type { FeatureKey } from '@s360/contracts';
import { useState } from 'react';
import { useAct, useConsole, useMay, useSubscriptions } from '@/components/console/session';
import { Top } from '@/components/console/shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Toggle } from '@/components/ui/choice';
import { Dialog } from '@/components/ui/dialog';
import { ErrorState, Skeleton } from '@/components/ui/states';

interface Row {
  key: FeatureKey;
  name: string;
  about: string;
  on: boolean;
  plans: string[];
  workspaces: number;
  allWorkspaces: number;
}

export default function Features() {
  const q = useConsole<{ items: Row[] }>('/features');
  const may = useMay('features.manage');
  const subscriptions = useSubscriptions();
  const [off, setOff] = useState<Row | null>(null);
  const act = useAct(() => setOff(null));
  const set = (f: Row, on: boolean) =>
    act.mutate({
      path: `/features/${f.key}`,
      method: 'PUT',
      body: { on },
      done: on ? `${f.name} is on again` : `${f.name} is off for everybody`,
    });
  return (
    <>
      <Top
        say={
          subscriptions
            ? 'Plans decide who gets which feature. The switch here turns one off for everybody at once, whatever the plan.'
            : 'Every workspace has every feature. The switch here turns one off for everybody at once.'
        }
      />
      {q.error ? (
        <ErrorState error={q.error} />
      ) : !q.data ? (
        <Card>
          <Skeleton />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {q.data.items.map((f) => (
              <li key={f.key} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4" data-testid="feature">
                <div className="min-w-0 flex-1 basis-64">
                  <h2 className="text-lg font-bold">{f.name}</h2>
                  <p className="text-sm text-muted">{f.about}</p>
                  {subscriptions && f.plans.length > 0 && (
                    <p className="mt-2 flex flex-wrap gap-1.5">
                      {f.plans.map((p) => (
                        <Badge key={p}>{p}</Badge>
                      ))}
                    </p>
                  )}
                </div>
                <p className="text-sm text-muted">
                  <span className="font-display text-2xl font-extrabold text-text">{f.workspaces}</span> of{' '}
                  {f.allWorkspaces} workspaces can use it
                </p>
                <Toggle
                  id={f.key}
                  checked={f.on}
                  disabled={!may || act.isPending}
                  onChange={(on) => (on ? set(f, true) : setOff(f))}
                >
                  <span className="w-8">{f.on ? 'On' : 'Off'}</span>
                </Toggle>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {off && (
        <Dialog
          open
          onOpenChange={(o) => !o && setOff(null)}
          title={`Switch ${off.name} off for everybody?`}
          description={`${off.workspaces} workspaces can use it now and lose it at once. What is saved there is kept.`}
        >
          <div className="flex justify-end gap-2">
            <Button onClick={() => setOff(null)}>Keep it on</Button>
            <Button variant="danger" disabled={act.isPending} onClick={() => set(off, false)}>
              Switch off
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
