'use client';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { MessagesTab, WorkspaceTab } from '@/components/greetings/admin';
import { MineTab } from '@/components/greetings/mine';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { LinkTabs } from '@/components/shell/page-tabs';

const HOME = '/settings/greetings';
const TABS = [
  { href: HOME, label: 'For you' },
  { href: `${HOME}?tab=rules`, label: 'When and how' },
  { href: `${HOME}?tab=messages`, label: 'Messages' },
];

function Greetings() {
  const tab = useSearchParams().get('tab');
  const admin = useCan('settings.read');
  const open = admin && (tab === 'rules' || tab === 'messages') ? tab : 'mine';
  return (
    <>
      <PageHeader
        title="Greetings"
        description={
          admin
            ? 'A short hello at the right moment. Choose yours, and what your whole workspace gets.'
            : 'A short hello at the right moment. Choose which ones you want.'
        }
      />
      {admin && <LinkTabs label="Greetings" tabs={TABS} current={open === 'mine' ? HOME : `${HOME}?tab=${open}`} />}
      {open === 'mine' ? <MineTab /> : open === 'rules' ? <WorkspaceTab /> : <MessagesTab />}
    </>
  );
}

export default function GreetingsPage() {
  return (
    <Suspense>
      <Greetings />
    </Suspense>
  );
}
