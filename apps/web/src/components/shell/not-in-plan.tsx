import Link from 'next/link';
import { Button } from '../ui/button';
import { Empty } from '../ui/states';

/** In place of a page whose feature is switched off for the workspace, or for everybody. */
export const NotInPlan = ({ name }: { name: string }) => (
  <div className="card rounded-2xl">
    <Empty
      title={`${name} is switched off`}
      art="security"
      action={
        <Button asChild>
          <Link href="/help">Open Help</Link>
        </Button>
      }
    >
      What was saved there is kept. An admin of your workspace can ask the Samp360 DIY team for it.
    </Empty>
  </div>
);
