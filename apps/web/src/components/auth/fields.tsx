'use client';
import { CircleAlert, CircleCheck, Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Input, Label } from '../ui/input';

/** A field that says what is wrong with it, and shows a tick once it is right. */
export function Field({
  id,
  label,
  error,
  ok,
  hint,
  optional,
  refused,
  ...p
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  error?: string | null;
  ok?: boolean;
  hint?: ReactNode;
  optional?: boolean;
  /** Red without words of its own: the server refused the form and does not say which part. */
  refused?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const secret = p.type === 'password';
  const about = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div>
      <Label htmlFor={id}>
        {label} {optional && <span className="font-normal text-muted">(if you like)</span>}
      </Label>
      <div className="relative">
        <Input
          {...p}
          id={id}
          type={secret && shown ? 'text' : p.type}
          aria-invalid={!!error || !!refused}
          aria-describedby={about}
          className={cn(
            'h-12 text-base',
            (secret || error || ok) && 'pr-12',
            secret && (error || ok) && 'pr-20',
            ok && !error && 'border-success',
          )}
        />
        <span className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
          {error ? (
            <CircleAlert className="fun-pop size-5 text-danger" aria-hidden />
          ) : (
            ok && <CircleCheck className="fun-pop size-5 text-success" aria-hidden />
          )}
          {secret && (
            <button
              type="button"
              onClick={() => setShown((s) => !s)}
              aria-label={shown ? 'Hide password' : 'Show password'}
              aria-pressed={shown}
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
            >
              {shown ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
          )}
        </span>
      </div>
      {error ? (
        <p id={`${id}-error`} className="fun-pop mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <div id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
            {hint}
          </div>
        )
      )}
    </div>
  );
}

/** One line above the form for what the server said: red when refused, green only when it said yes. */
export function Notice({ tone, children }: { tone: 'bad' | 'good'; children: ReactNode }) {
  const Icon = tone === 'bad' ? CircleAlert : CircleCheck;
  return (
    <p
      role={tone === 'bad' ? 'alert' : 'status'}
      className={cn(
        'fun-pop flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold',
        tone === 'bad' ? 'border-danger/45 bg-danger/10 text-danger' : 'border-success/45 bg-success/10 text-success',
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden /> {children}
    </p>
  );
}

/** How hard a password is to guess, roughly: length first, then variety. The rule itself is the server's. */
export function strengthOf(v: string): 0 | 1 | 2 | 3 | 4 {
  if (!v) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(v)).length;
  const varied = new Set(v).size;
  if (v.length < 14 || varied < 6 || !/[a-z]/i.test(v) || !/\d/.test(v)) return 1;
  return v.length >= 20 && kinds >= 3 ? 4 : v.length >= 17 || kinds >= 3 ? 3 : 2;
}
const WORDS = ['', 'Too weak', 'Good enough', 'Strong', 'Very strong'];
export function Strength({ value }: { value: string }) {
  const n = strengthOf(value);
  return (
    <div>
      <div className="flex gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 flex-1 rounded-full transition-colors duration-300',
              i > n ? 'bg-surface-3' : n === 1 ? 'bg-danger' : n === 2 ? 'bg-warning' : 'bg-success',
            )}
          />
        ))}
      </div>
      <p className="mt-1.5" aria-live="polite">
        {n ? `${WORDS[n]}. ` : ''}At least 14 characters, with letters and numbers.
      </p>
    </div>
  );
}
