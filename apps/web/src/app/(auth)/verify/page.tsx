'use client';
import { Check, Mail } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AuthFrame } from '@/components/auth/auth-frame';
import { Button } from '@/components/ui/button';
import { Title } from '@/components/ui/title';
import { Loading } from '@/components/ui/states';
import { api } from '@/lib/api';

/** Confirms the address of an account request. Pressed by a person, because some mail programs open links by themselves. */
export default function VerifyPage() {
  const token = useRef('');
  const [state, setState] = useState<'ask' | 'busy' | 'good' | 'bad'>('ask');
  useEffect(() => {
    token.current = window.location.hash.slice(1);
    window.history.replaceState(null, '', '/verify');
    if (!token.current) setState('bad');
  }, []);
  const confirm = async () => {
    setState('busy');
    try {
      await api('/auth/verify', { method: 'POST', body: { token: token.current } });
      setState('good');
    } catch {
      setState('bad');
    }
  };
  const [title, text] = {
    ask: ['Is this your address?', 'Confirm it, so that the admin knows the request is really yours.'],
    busy: ['', ''],
    good: ['Your address is confirmed', 'An admin looks at your request next. You can sign in once it is approved.'],
    bad: ['This link does not work any more', 'It may have been used already, or the request has been decided.'],
  }[state] as [string, string];
  return (
    <AuthFrame
      mood={state === 'good' ? 'good' : state === 'bad' ? 'bad' : 'calm'}
      tone="blue"
      picture={
        state === 'good'
          ? { p: { id: 'ok', icon: <Check /> }, say: 'Your address is confirmed.' }
          : { p: { id: 'mail', icon: <Mail /> }, say: 'Checking your address.' }
      }
    >
      {state === 'busy' ? (
        <Loading label="Confirming" />
      ) : (
        <div className="flex flex-col items-center gap-3 text-center" role="status">
          <Title>{title}</Title>
          <p className="text-base text-muted">{text}</p>
          {state === 'ask' ? (
            <Button variant="primary" size="lg" className="mt-3" onClick={confirm}>
              Yes, confirm it
            </Button>
          ) : (
            <Button asChild variant="primary" size="lg" className="mt-3">
              <Link href="/login">Go to sign in</Link>
            </Button>
          )}
        </div>
      )}
    </AuthFrame>
  );
}
