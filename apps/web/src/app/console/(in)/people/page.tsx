'use client';
import type { ConsoleUser } from '@s360/contracts';
import { usePaged } from '@/components/console/parts';
import { PeopleTable } from '@/components/console/people-table';
import { Top } from '@/components/console/shell';
import { Card } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/states';

export default function People() {
  const l = usePaged<ConsoleUser>('/users', 'Name, e-mail or workspace');
  return (
    <>
      <Top />
      <Card>
        {l.error ? (
          <ErrorState error={l.error} />
        ) : !l.items ? (
          <Skeleton />
        ) : (
          <PeopleTable items={l.items} tools={l.search} footer={l.footer} pageSize={l.pageSize} />
        )}
      </Card>
    </>
  );
}
