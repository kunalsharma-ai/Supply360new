'use client';
import { Clapperboard, Sparkles } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { HelpCentre } from '@/components/help/help-centre';
import { Support } from '@/components/help/support';
import { PageHeader } from '@/components/page-header';
import { LinkTabs } from '@/components/shell/page-tabs';
import { useShell } from '@/components/shell/shell-context';
import { Button } from '@/components/ui/button';

const Story = dynamic(() => import('@/components/greetings/story'), { ssr: false });

export default function HelpPage() {
  const asking = useSearchParams().get('view') === 'requests';
  const { openHow } = useShell();
  const [film, setFilm] = useState(false);
  return (
    <>
      <PageHeader
        title={asking ? 'Ask for support' : 'How can we help?'}
        description={
          asking
            ? 'Write to the admins of your workspace and read their answers.'
            : 'Answers, step-by-step guides, and people to ask.'
        }
        actions={
          <>
            <Button onClick={() => setFilm(true)}>
              <Clapperboard /> Watch the film
            </Button>
            <Button onClick={openHow}>
              <Sparkles /> How Samp360 DIY works
            </Button>
          </>
        }
      />
      <LinkTabs
        label="Help"
        current={asking ? '/help?view=requests' : '/help'}
        tabs={[
          { href: '/help', label: 'Answers and guides' },
          { href: '/help?view=requests', label: 'Ask for support' },
        ]}
      />
      <div className="page-in" key={String(asking)}>
        {asking ? <Support /> : <HelpCentre inside />}
      </div>
      {film && (
        <Story
          title="This is Samp360 DIY"
          line="Who we are and how we help, in one minute."
          sound
          leaveText="Back to Help"
          onDone={() => setFilm(false)}
        />
      )}
    </>
  );
}
