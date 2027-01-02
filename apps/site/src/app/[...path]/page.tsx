import { notFound } from 'next/navigation';
import { SITE_PAGES, sitePage } from '@s360/contracts';
import { Body } from '@/components/pages';
import { Shell } from '@/components/shell';
import { metaOf } from '@/lib/meta';

type Props = { params: Promise<{ path: string[] }> };
export const dynamicParams = false;
export const generateStaticParams = () =>
  SITE_PAGES.filter((p) => p.path !== '/').map((p) => ({ path: p.path.slice(1).split('/') }));
const pathOf = async (p: Props) => '/' + (await p.params).path.join('/');

export const generateMetadata = async (p: Props) => metaOf(await pathOf(p));
export default async function Page(p: Props) {
  const path = await pathOf(p);
  if (!sitePage(path)) notFound();
  return (
    <Shell path={path} closing={!['/contact', '/get-started', '/privacy'].includes(path)}>
      <Body path={path} />
    </Shell>
  );
}
