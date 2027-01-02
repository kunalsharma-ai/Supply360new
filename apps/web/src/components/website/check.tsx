'use client';
import type { SiteCheck } from '@s360/contracts';
import { useMutation } from '@tanstack/react-query';
import { SearchCheck } from 'lucide-react';
import { api } from '@/lib/api';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { DataTable } from '../ui/data-table';
import { Empty, ErrorState, Loading } from '../ui/states';

/** Opens the live website the way a search engine does: every page, every link, titles, headings, pictures, schema. */
export function CheckTab() {
  const m = useMutation({ mutationFn: () => api<SiteCheck>('/site/check', { method: 'POST' }) });
  const bad = m.data?.findings.filter((f) => f.level === 'error').length ?? 0;
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="SEO check"
        description="Opens every page and link of the live website and lists what search engines would stumble over."
        action={
          <Button variant="primary" onClick={() => m.mutate()} disabled={m.isPending}>
            <SearchCheck /> {m.data ? 'Check again' : 'Check now'}
          </Button>
        }
      />
      {m.isPending ? (
        <Loading label="Opening every page" />
      ) : m.error ? (
        <ErrorState error={m.error} />
      ) : (
        m.data && (
          <>
            <CardBody>
              <p className="text-lg font-semibold" role="status">
                {m.data.pages} pages and {m.data.links} links read: {bad} {bad === 1 ? 'error' : 'errors'},{' '}
                {m.data.findings.length - bad} to look at.
              </p>
            </CardBody>
            {m.data.findings.length ? (
              <DataTable
                id="site-check"
                label="What was found"
                rows={m.data.findings}
                rowKey={(f) => f.path + f.text}
                columns={[
                  {
                    key: 'level',
                    head: 'Weight',
                    sort: (f) => f.level,
                    cell: (f) => (
                      <Badge tone={f.level === 'error' ? 'danger' : 'warning'}>
                        {f.level === 'error' ? 'Error' : 'Look at it'}
                      </Badge>
                    ),
                  },
                  { key: 'path', head: 'Page', sort: (f) => f.path, cell: (f) => f.path },
                  { key: 'text', head: 'Found', wide: true, cell: (f) => f.text },
                ]}
              />
            ) : (
              <Empty title="Nothing to repair">
                Every page has its title, description, one main heading, described pictures and working links.
              </Empty>
            )}
          </>
        )
      )}
    </Card>
  );
}
