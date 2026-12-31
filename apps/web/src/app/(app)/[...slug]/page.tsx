import { notFound } from 'next/navigation';

/** Any address without a page. The menu stays, because this lies inside the app's layout. */
export default function Nowhere() {
  notFound();
}
