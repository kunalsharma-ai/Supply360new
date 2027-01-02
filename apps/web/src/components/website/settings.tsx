'use client';
import { SITE_IMAGES, SITE_PAGES, SitePageSeo, SiteSettings, type SiteAdmin, type SitePage } from '@s360/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useCan } from '../session';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardBody, CardHeader } from '../ui/card';
import { DataTable } from '../ui/data-table';
import { Dialog } from '../ui/dialog';
import { Field } from '../ui/field';
import { Input, Select, Textarea } from '../ui/input';

type Site = { site: SiteAdmin };

/** Checks with the same rules as the server, saves, and says so. */
function useSave(done?: () => void) {
  const qc = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: (v: SiteSettings) => api<SiteSettings>('/site/admin', { method: 'PUT', body: v }),
    onSuccess: (settings) => {
      qc.setQueryData<SiteAdmin>(['site'], (x) => x && { ...x, settings });
      toast.success('Saved. The website follows within five minutes.');
      done?.();
    },
    onError: (e) => toast.error(e.message),
  });
  const save = (v: SiteSettings) => {
    const r = SiteSettings.safeParse(v);
    setErrors(r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message])));
    if (r.success) m.mutate(r.data);
  };
  return { save, errors, busy: m.isPending };
}
const words = (f: FormData, k: string) => String(f.get(k) ?? '').trim() || undefined;

/** How a page looks in a list of search results, with what is typed right now. */
function Snippet({
  address,
  path,
  title,
  text,
}: {
  address: string | null;
  path: string;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-white p-4 text-[#202124]" data-testid="snippet">
      <p className="truncate text-xs text-[#4d5156]">
        {(address ?? 'https://your-website').replace(/\/$/, '')}
        {path === '/' ? '' : path}
      </p>
      <p className="mt-1 truncate text-lg text-[#1a0dab]">{title}</p>
      <p className="line-clamp-2 text-sm text-[#4d5156]">{text}</p>
    </div>
  );
}
const Count = ({ n, best }: { n: number; best: [number, number] }) => (
  <>
    {n} letters. {n < best[0] ? 'A little short' : n > best[1] ? 'Search engines will cut it' : 'A good length'} (
    {best[0]} to {best[1]} is best).
  </>
);

export function PagesTab({ site }: Site) {
  const can = useCan('settings.manage');
  const [open, setOpen] = useState<SitePage | null>(null);
  const own = site.settings.pages;
  return (
    <Card className="overflow-hidden">
      <DataTable
        id="site-pages"
        label="Pages of the website"
        rows={[...SITE_PAGES]}
        rowKey={(p) => p.path}
        rowTestId="site-page"
        pageSize={50}
        search={(p) =>
          `${p.name} ${p.path} ${own[p.path]?.title ?? p.title} ${own[p.path]?.focus ?? p.focus} ${p.keywords.join(' ')}`
        }
        searchLabel="Search pages and keywords"
        columns={[
          {
            key: 'page',
            head: 'Page',
            wide: true,
            sort: (p) => p.path,
            cell: (p) => (
              <div>
                <span className="block font-semibold">{own[p.path]?.title ?? p.title}</span>
                <span className="block text-muted">{p.path}</span>
              </div>
            ),
          },
          {
            key: 'focus',
            head: 'Main keyword',
            sort: (p) => own[p.path]?.focus ?? p.focus,
            cell: (p) => own[p.path]?.focus ?? p.focus,
          },
          {
            key: 'state',
            head: 'In search',
            optional: true,
            sort: (p) => own[p.path]?.robots ?? 'index',
            cell: (p) =>
              (own[p.path]?.robots ?? (p.noindex ? 'noindex' : 'index')) === 'index' ? (
                <Badge tone="success">Yes</Badge>
              ) : (
                <Badge tone="warning">Left out</Badge>
              ),
          },
          {
            key: 'changed',
            head: 'Text',
            optional: true,
            cell: (p) =>
              own[p.path] ? <Badge tone="accent">Changed here</Badge> : <Badge tone="neutral">As built</Badge>,
          },
          {
            key: 'do',
            head: 'Actions',
            quiet: true,
            cell: (p) =>
              can && (
                <Button size="sm" aria-label={`Change: ${p.name}`} onClick={() => setOpen(p)}>
                  <Pencil />
                </Button>
              ),
          },
        ]}
      />
      {open && <PageDialog site={site} page={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

function PageDialog({ site, page: p, onClose }: { site: SiteAdmin; page: SitePage; onClose: () => void }) {
  const was = site.settings.pages[p.path] ?? {};
  const { save, errors, busy } = useSave(onClose);
  const [title, setTitle] = useState(was.title ?? p.title);
  const [text, setText] = useState(was.description ?? p.description);
  const err = (k: string) => errors[`pages.${p.path}.${k}`];
  /** Only what differs from the built-in text is kept, so later improvements of the rest still arrive. */
  const put = (own: SitePageSeo) => {
    const { [p.path]: _, ...rest } = site.settings.pages;
    const kept = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined));
    save({ ...site.settings, pages: Object.keys(kept).length ? { ...rest, [p.path]: kept } : rest });
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const differs = (k: string, built: string) => (words(f, k) === built ? undefined : words(f, k));
    const keys = (words(f, 'keywords') ?? '')
      .split(/[,\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
    put({
      title: differs('title', p.title),
      description: differs('description', p.description),
      focus: differs('focus', p.focus),
      keywords: keys.join() === p.keywords.join() ? undefined : keys,
      canonical: words(f, 'canonical'),
      robots: f.get('robots') === (p.noindex ? 'noindex' : 'index') ? undefined : (f.get('robots') as 'index'),
      sitemap: f.get('sitemap') === 'on' ? undefined : false,
      schema: f.get('schema') === 'on' ? undefined : false,
      socialTitle: words(f, 'socialTitle'),
      socialDescription: words(f, 'socialDescription'),
      socialImage: words(f, 'socialImage'),
      intro: words(f, 'intro'),
    });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} size="lg" title={p.name} description={p.path}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <Snippet address={site.address} path={p.path} title={title} text={text} />
        </div>
        <Field
          className="sm:col-span-2"
          label="Title in search"
          error={err('title')}
          hint={<Count n={title.length} best={[30, 60]} />}
        >
          <Input name="title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field
          className="sm:col-span-2"
          label="Description in search"
          error={err('description')}
          hint={<Count n={text.length} best={[70, 160]} />}
        >
          <Textarea name="description" value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label="Main keyword" error={err('focus')} hint="The one search this page answers.">
          <Input name="focus" defaultValue={was.focus ?? p.focus} />
        </Field>
        <Field label="Supporting keywords" error={err('keywords')} hint="With commas between them.">
          <Input name="keywords" defaultValue={(was.keywords ?? p.keywords).join(', ')} />
        </Field>
        <Field
          className="sm:col-span-2"
          label="First paragraph on the page"
          error={err('intro')}
          hint="Empty keeps the built-in one."
        >
          <Textarea name="intro" defaultValue={was.intro} />
        </Field>
        <Field label="Title when shared" error={err('socialTitle')} hint="Empty takes the title above.">
          <Input name="socialTitle" defaultValue={was.socialTitle} />
        </Field>
        <Field label="Text when shared" error={err('socialDescription')} hint="Empty takes the description above.">
          <Input name="socialDescription" defaultValue={was.socialDescription} />
        </Field>
        <Field
          label="Picture when shared"
          error={err('socialImage')}
          hint="An address, 1200 by 630. Empty takes the built-in picture."
        >
          <Input name="socialImage" defaultValue={was.socialImage} />
        </Field>
        <Field
          label="Main address (canonical)"
          error={err('canonical')}
          hint="Only if another page has the same text. Empty is this page."
        >
          <Input name="canonical" defaultValue={was.canonical} />
        </Field>
        <Field label="May search engines show it?">
          <Select name="robots" defaultValue={was.robots ?? (p.noindex ? 'noindex' : 'index')}>
            <option value="index">Yes</option>
            <option value="noindex">No, leave it out</option>
          </Select>
        </Field>
        <div className="space-y-2 self-end text-sm font-medium">
          {(
            [
              ['sitemap', 'List it in the sitemap'],
              ['schema', 'Send structured data (schema)'],
            ] as const
          ).map(([k, t]) => (
            <label key={k} className="flex items-center gap-2.5">
              <input
                type="checkbox"
                name={k}
                defaultChecked={was[k] !== false}
                className="size-5 accent-[var(--accent)]"
              />
              {t}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
          {site.settings.pages[p.path] && (
            <Button type="button" onClick={() => put({})} disabled={busy}>
              <RotateCcw /> Back to the built-in text
            </Button>
          )}
          <Button type="submit" variant="primary" disabled={busy}>
            <Save /> Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const Bar = ({ busy, children }: { busy: boolean; children?: ReactNode }) => (
  <div className="flex flex-wrap justify-end gap-2">
    {children}
    <Button type="submit" variant="primary" disabled={busy}>
      <Save /> Save
    </Button>
  </div>
);

/** What screen readers and picture search are told about each screen on the website. */
export function PicturesTab({ site }: Site) {
  const can = useCan('settings.manage');
  const { save, errors, busy } = useSave();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const images: Record<string, string> = {};
    for (const [k, built] of Object.entries(SITE_IMAGES)) {
      const v = words(f, k);
      if (v && v !== built) images[k] = v;
    }
    save({ ...site.settings, images });
  };
  return (
    <Card>
      <CardHeader
        title="What the pictures show"
        description="Read aloud to people who cannot see them, and read by picture search. Say what is in the picture, in one sentence."
      />
      <CardBody>
        <form onSubmit={submit}>
          <fieldset disabled={!can} className="grid gap-4 lg:grid-cols-2">
            {Object.entries(SITE_IMAGES).map(([k, built]) => (
              <Field
                key={k}
                label={k.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase())}
                error={errors[`images.${k}`]}
              >
                <Textarea name={k} defaultValue={site.settings.images[k] ?? built} />
              </Field>
            ))}
            {can && (
              <div className="lg:col-span-2">
                <Bar busy={busy} />
              </div>
            )}
          </fieldset>
        </form>
      </CardBody>
    </Card>
  );
}

export function RedirectsTab({ site }: Site) {
  const can = useCan('settings.manage');
  const { save, errors, busy } = useSave();
  const [rows, setRows] = useState(site.settings.redirects);
  const set = (i: number, r: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((x, k) => (k === i ? { ...x, ...r } : x)));
  return (
    <Card>
      <CardHeader
        title="Old addresses"
        description="When a page below Platform, Solutions, Guides or Tools moves, lead its old address to the new one. Visitors and search engines follow (301)."
      />
      <CardBody>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({ ...site.settings, redirects: rows.filter((r) => r.from || r.to) });
          }}
        >
          <fieldset disabled={!can} className="space-y-3">
            {rows.map((r, i) => (
              <div key={i} className="grid items-start gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <Field label="Old address" error={errors[`redirects.${i}.from`]}>
                  <Input value={r.from} placeholder="/old-page" onChange={(e) => set(i, { from: e.target.value })} />
                </Field>
                <Field label="Leads to" error={errors[`redirects.${i}.to`]}>
                  <Input value={r.to} placeholder="/platform" onChange={(e) => set(i, { to: e.target.value })} />
                </Field>
                <Button
                  type="button"
                  className="sm:mt-6.5"
                  aria-label={`Remove ${r.from || 'this line'}`}
                  onClick={() => setRows(rows.filter((_, k) => k !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            {!rows.length && <p className="text-sm text-muted">None yet.</p>}
            {can && (
              <Bar busy={busy}>
                <Button type="button" onClick={() => setRows([...rows, { from: '', to: '' }])}>
                  <Plus /> Add one
                </Button>
              </Bar>
            )}
          </fieldset>
        </form>
      </CardBody>
    </Card>
  );
}

export function DetailsTab({ site }: Site) {
  const can = useCan('settings.manage');
  const { save, errors, busy } = useSave();
  const { company: c, tracking: t } = site.settings;
  // Tag Manager can run any code, so the website does not load it on the address of the app.
  const shared = !!site.address && new URL(site.address).origin === location.origin;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save({
      ...site.settings,
      company: {
        legalName: words(f, 'legalName'),
        email: words(f, 'email'),
        phone: words(f, 'phone'),
        address: words(f, 'address'),
        profiles: (words(f, 'profiles') ?? '').split(/\s+/).filter(Boolean),
      },
      tracking: {
        google: words(f, 'google'),
        bing: words(f, 'bing'),
        ga4: words(f, 'ga4'),
        gtm: words(f, 'gtm') ?? (shared ? t.gtm : undefined),
      },
    });
  };
  const line = (k: string, label: string, value: string | undefined, error: string | undefined, hint?: string) => (
    <Field label={label} error={error} hint={hint}>
      <Input name={k} defaultValue={value} />
    </Field>
  );
  return (
    <form onSubmit={submit}>
      <fieldset disabled={!can} className="grid items-start gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader
            title="Company"
            description="Shown in the footer, on Contact and on Privacy, and told to search engines. Empty fields are left out."
          />
          <CardBody className="space-y-4">
            {line('legalName', 'Legal name', c.legalName, errors['company.legalName'])}
            {line('email', 'Public e-mail', c.email, errors['company.email'])}
            {line('phone', 'Phone', c.phone, errors['company.phone'])}
            {line('address', 'Address', c.address, errors['company.address'])}
            <Field
              label="Profiles"
              error={Object.entries(errors).find(([k]) => k.startsWith('company.profiles'))?.[1]}
              hint="Such as LinkedIn. One address on each line."
            >
              <Textarea name="profiles" defaultValue={c.profiles.join('\n')} />
            </Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title="Search and statistics"
            description="Visitors are asked first. Nothing is loaded from Google before they agree."
          />
          <CardBody className="space-y-4">
            {line(
              'google',
              'Google Search Console',
              t.google,
              errors['tracking.google'],
              'The content of the google-site-verification tag.',
            )}
            {line(
              'bing',
              'Bing Webmaster Tools',
              t.bing,
              errors['tracking.bing'],
              'The content of the msvalidate.01 tag.',
            )}
            {line('ga4', 'Google Analytics 4', t.ga4, errors['tracking.ga4'], 'Starts with G-.')}
            {!shared &&
              line(
                'gtm',
                'Google Tag Manager',
                t.gtm,
                errors['tracking.gtm'],
                'Starts with GTM-. Use this or Analytics, not both for the same numbers.',
              )}
            {can && <Bar busy={busy} />}
          </CardBody>
        </Card>
      </fieldset>
    </form>
  );
}
