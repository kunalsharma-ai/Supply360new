import { FolderKanban, House } from 'lucide-react';
import Link from 'next/link';
import { Art } from '@/components/art/art';
import { Button } from '@/components/ui/button';

/** An address that leads nowhere; the menu and the header stay. */
export default function NotFound() {
  return (
    <div className="card mx-auto mt-6 flex max-w-xl flex-col items-center gap-2 rounded-2xl px-6 py-12 text-center">
      <Art name="empty" className="mb-3 h-auto w-44" />
      <h1 className="text-2xl font-bold tracking-tight">This page is not here</h1>
      <p className="max-w-sm text-pretty text-muted">
        The address may have changed, or it was typed wrong. Search in the header finds every page and project.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <Button asChild variant="primary">
          <Link href="/dashboard">
            <House /> Go to Home
          </Link>
        </Button>
        <Button asChild>
          <Link href="/projects">
            <FolderKanban /> See the projects
          </Link>
        </Button>
      </div>
    </div>
  );
}
