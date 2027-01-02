import { Home } from '@/components/home';
import { Shell } from '@/components/shell';
import { metaOf } from '@/lib/meta';

export const generateMetadata = () => metaOf('/');
export default function Page() {
  return (
    <Shell path="/">
      <Home />
    </Shell>
  );
}
