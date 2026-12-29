import { redirect } from 'next/navigation';

/** The filter page became part of the Audience Finder; old links and bookmarks still open what they pointed at. */
export default async function Page({ searchParams }: { searchParams: Promise<{ segment?: string | string[] }> }) {
  const { segment } = await searchParams;
  redirect(
    typeof segment === 'string' ? `/audience/finder?segment=${encodeURIComponent(segment)}` : '/audience/finder',
  );
}
