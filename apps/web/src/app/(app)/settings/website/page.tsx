'use client';
import type { SiteAdmin } from '@s360/contracts';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { PageHeader } from '@/components/page-header';
import { useCan } from '@/components/session';
import { LinkTabs } from '@/components/shell/page-tabs';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, ErrorState, Loading, NoPermission } from '@/components/ui/states';
import { CheckTab } from '@/components/website/check';
import { Enquiries } from '@/components/website/enquiries';
import { DetailsTab, PagesTab, PicturesTab, RedirectsTab } from '@/components/website/settings';
import { api } from '@/lib/api';

const HOME = '/settings/website';
const TABS = {
  pages: 'Pages',
  pictures: 'Pictures',
  redirects: 'Redirects',
  details: 'Company and tracking',
  check: 'SEO check',
  enquiries: 'Enquiries',
} as const;
type Tab = keyof typeof TABS;
const href = (t: Tab) => (t === 'pages' ? HOME : `${HOME}?tab=${t}`);

function Website() {
  const asked = useSearchParams().get('tab') as Tab | null;
  const can = useCan('settings.read');
  const manage = useCan('settings.manage');
  const q = useQuery({ queryKey: ['site'], queryFn: () => api<SiteAdmin>('/site/admin'), enabled: can });
  const tabs = (Object.keys(TABS) as Tab[]).filter((t) => manage || (t !== 'check' && t !== 'enquiries'));
  const open = asked && tabs.includes(asked) ? asked : 'pages';
  if (!can) return <NoPermission permission="settings.read" />;
  return (
    <>
      <PageHeader
        title="Website"
        description="How the public website looks in search, and who wrote to you through it. A change is there within five minutes."
        actions={
          q.data?.address && (
            <Button asChild>
              <a href={q.data.address} target="_blank" rel="noopener">
                <ExternalLink /> Open the website
              </a>
            </Button>
          )
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : q.error || !q.data ? (
        <ErrorState error={q.error} />
      ) : !q.data.runs ? (
        <Card>
          <Empty title="This workspace does not run the website">
            The server decides which workspace does (S360_SITE_TENANT).
          </Empty>
        </Card>
      ) : (
        <>
          <LinkTabs label="Website" tabs={tabs.map((t) => ({ href: href(t), label: TABS[t] }))} current={href(open)} />
          {open === 'pages' && <PagesTab site={q.data} />}
          {open === 'pictures' && <PicturesTab site={q.data} />}
          {open === 'redirects' && <RedirectsTab site={q.data} />}
          {open === 'details' && <DetailsTab site={q.data} />}
          {open === 'check' && <CheckTab />}
          {open === 'enquiries' && <Enquiries />}
        </>
      )}
    </>
  );
}

export default function WebsitePage() {
  return (
    <Suspense>
      <Website />
    </Suspense>
  );
}
