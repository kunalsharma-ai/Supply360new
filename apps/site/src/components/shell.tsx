import type { ReactNode } from 'react';
import { sitePage } from '@s360/contracts';
import { FEATURES } from '@/content/features';
import { GUIDES } from '@/content/guides';
import { SOLUTIONS } from '@/content/solutions';
import { crumbs } from '@/lib/crumbs';
import { schemaOf } from '@/lib/schema';
import { APP_URL, getPage, getSite, trackers } from '@/lib/site';
import { Logo } from './logo';
import { Button, Dots, Icon } from './ui';

const MENU = ['/platform', '/how-it-works', '/demo', '/solutions', '/data-security', '/faq', '/about', '/contact'];
const name = (p: string) => sitePage(p)!.name;

function Header({ path }: { path: string }) {
  const link = (p: string) => (
    <a key={p} href={p} aria-current={p === path ? 'page' : undefined}>
      {name(p)}
    </a>
  );
  return (
    <header className="top">
      <div className="wrap top-row">
        <a className="top-logo" href="/">
          <Logo id="lt" />
          <b aria-hidden>DIY</b>
        </a>
        <nav className="top-nav" aria-label="Main">
          {MENU.map(link)}
        </nav>
        <div className="top-doors">
          <a className="top-login" href={`${APP_URL}/login`}>
            Log in
          </a>
          <a className="btn btn-hot btn-small" href={`${APP_URL}/signup`}>
            Create account
          </a>
        </div>
        <details className="top-menu" data-menu>
          <summary aria-label="Menu">
            <i />
            <i />
          </summary>
          <nav aria-label="Menu">
            {['/', ...MENU, '/film', '/guides'].map(link)}
            <a href={`${APP_URL}/login`}>Log in</a>
            <a className="btn btn-hot" href={`${APP_URL}/signup`}>
              Create account
            </a>
          </nav>
        </details>
      </div>
    </header>
  );
}

const COLUMNS: [string, string[]][] = [
  ['Product', ['/platform', ...FEATURES.map((f) => f.path), '/demo']],
  ['Who it is for', ['/solutions', ...SOLUTIONS.map((f) => f.path), '/panels', '/coverage', '/integrations']],
  ['Learn', ['/guides', ...GUIDES.map((g) => g.path), '/tools/survey-sample-calculator', '/glossary']],
  [
    'Samp360 DIY',
    ['/about', '/film', '/how-it-works', '/data-security', '/faq', '/contact', '/get-started', '/privacy'],
  ],
];

async function Footer() {
  const { company } = await getSite();
  return (
    <footer className="foot">
      <div className="wrap">
        <div className="foot-top">
          <Logo id="lf" dark />
          <p>The right people for every survey.</p>
        </div>
        <nav className="foot-grid" aria-label="All pages">
          {COLUMNS.map(([head, paths]) => (
            <div key={head}>
              <h2>{head}</h2>
              <ul>
                {paths.map((p) => (
                  <li key={p}>
                    <a href={p}>{name(p)}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="foot-end">
          <p>
            © 2027 {company.legalName ?? 'Samp360 DIY'}
            {company.address ? `, ${company.address}` : ''}
          </p>
          <p>
            {company.email && <a href={`mailto:${company.email}`}>{company.email}</a>}
            {company.phone && <a href={`tel:${company.phone.replace(/[^+\d]/g, '')}`}>{company.phone}</a>}
            {company.profiles.map((u) => (
              <a key={u} href={u} rel="noopener">
                {new URL(u).hostname.replace(/^www\./, '').split('.')[0]}
              </a>
            ))}
            <button type="button" data-consent-open hidden>
              Statistics
            </button>
          </p>
        </div>
      </div>
    </footer>
  );
}

/** Everything round a page: header, main part, footer, schema data and, if the admin set it, the question about statistics. */
export async function Shell({
  path,
  children,
  closing = true,
}: {
  path: string;
  children: ReactNode;
  closing?: boolean;
}) {
  const [site, page] = [await getSite(), await getPage(path)];
  const { ga4, gtm } = trackers(site);
  return (
    <>
      <a className="skip" href="#main">
        Skip to the page
      </a>
      <Header path={path} />
      <main id="main" tabIndex={-1}>
        {children}
        {closing && <Closing />}
      </main>
      <Footer />
      {page.schema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaOf(page, site)).replace(/</g, '\\u003c') }}
        />
      )}
      {(ga4 || gtm) && (
        <aside className="consent" data-consent data-ga4={ga4} data-gtm={gtm} aria-label="Statistics" hidden>
          <p>
            May we count visits with Google Analytics? It helps us see which pages are useful.{' '}
            <a href="/privacy">Privacy</a>
          </p>
          <button type="button" className="btn btn-ink btn-small" value="yes">
            Yes, fine
          </button>
          <button type="button" className="btn btn-line btn-small" value="no">
            No
          </button>
        </aside>
      )}
    </>
  );
}

const Closing = () => (
  <section className="band deep hue-royal closing">
    <div className="wrap closing-row">
      <div>
        <h2>Bring a project. See who is there.</h2>
        <p>Tell us who you want to reach, and we show you the tool on your own kind of study.</p>
        <div className="row">
          <Button href={`${APP_URL}/signup`}>Create account</Button>
          <Button href="/demo" kind="line">
            Try the demo
          </Button>
        </div>
      </div>
      <Dots
        show={['rings', { icon: 'users' }, { icon: 'rocket' }, { icon: 'check' }]}
        way="swirl"
        className="closing-dots"
      />
    </div>
  </section>
);

export const Crumbs = ({ path }: { path: string }) => (
  <nav className="crumbs" aria-label="You are here">
    <ol>
      {crumbs(path).map((c, i, all) => (
        <li key={c.path}>
          {i < all.length - 1 ? <a href={c.path}>{c.name}</a> : <span aria-current="page">{c.name}</span>}
        </li>
      ))}
    </ol>
  </nav>
);
export const Lock = () => <Icon name="lock" size={18} />;
