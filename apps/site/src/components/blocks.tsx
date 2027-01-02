import type { ReactNode } from 'react';
import { sitePage } from '@s360/contracts';
import type { IconName } from '@s360/brand/icons';
import type { Guide, Hue, Part } from '@/content/types';
import { getPage } from '@/lib/site';
import { Crumbs } from './shell';
import { Arrow, Dots, type DotShape, Questions, Rich, Shot } from './ui';

/** The head of every page below the home page. */
export async function Head({
  path,
  h1,
  lead,
  hue,
  show,
  way,
  children,
}: {
  path: string;
  h1: string;
  lead: string;
  hue: Hue;
  show: DotShape[];
  way?: string;
  children?: ReactNode;
}) {
  const { intro } = await getPage(path);
  return (
    <section className={`band deep hue-${hue} head`}>
      <div className="wrap head-row">
        <div className="head-text">
          <Crumbs path={path} />
          <h1>{h1}</h1>
          <p className="lead">
            <Rich>{intro ?? lead}</Rich>
          </p>
          {children}
        </div>
        <Dots show={show} way={way} className="head-dots" />
      </div>
    </section>
  );
}
export const icons = (...n: IconName[]): DotShape[] => n.map((icon) => ({ icon }));

export const Parts = ({ parts }: { parts: (Part & Partial<Guide['parts'][number]>)[] }) =>
  parts.map((p) => (
    <section
      key={p.title}
      className={`part ${p.shot ? 'part-shot' : ''}`}
      id={p.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-$/, '')}
    >
      <h2>{p.title}</h2>
      <div className="prose">
        {p.text.map((t) => (
          <p key={t}>
            <Rich>{t}</Rich>
          </p>
        ))}
        {p.sum && <p className="sum">{p.sum}</p>}
        {p.table && (
          <div className="table" tabIndex={0} role="region" aria-label={p.title}>
            <table>
              <thead>
                <tr>
                  {p.table.head.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {p.table.rows.map((r) => (
                  <tr key={r.join()}>
                    {r.map((c, i) =>
                      i ? (
                        <td key={i}>{c}</td>
                      ) : (
                        <th key={i} scope="row">
                          {c}
                        </th>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {p.list && (
          <dl className="points">
            {p.list.map(([what, text]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  <Rich>{text}</Rich>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {p.shot && <Shot name={p.shot} />}
    </section>
  ));

/** Where to go next, with the words of the page list. */
export const Related = ({ paths, title = 'Read on' }: { paths: string[]; title?: string }) => (
  <section className="band light related">
    <div className="wrap">
      <h2>{title}</h2>
      <ul className="go">
        {paths.map((p) => {
          const s = sitePage(p)!;
          return (
            <li key={p}>
              <a href={p}>
                <b>{s.name}</b>
                <span>{s.description}</span>
                <Arrow />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  </section>
);
export const Ask = ({ items }: { items: { q: string; a: string }[] }) => (
  <section className="band white">
    <div className="wrap ask">
      <h2>Questions people ask</h2>
      <Questions items={items} />
    </div>
  </section>
);
