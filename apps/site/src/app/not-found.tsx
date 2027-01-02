import { Dots } from '@/components/ui';

export const metadata = { title: 'This page does not exist | Samp360 DIY', robots: { index: false, follow: true } };
export default function NotFound() {
  return (
    <main className="band deep hue-royal lost">
      <div className="wrap">
        <Dots show={[{ text: '404' }, { icon: 'user-search' }]} way="burst" className="lost-dots" />
        <h1>Nobody lives at this address</h1>
        <p className="lead">The page has moved or never existed. These are good places to go on:</p>
        <p className="row">
          <a className="btn btn-hot" href="/">
            Home
          </a>
          <a className="btn btn-line" href="/platform">
            Features
          </a>
          <a className="btn btn-line" href="/contact">
            Contact
          </a>
        </p>
      </div>
    </main>
  );
}
