'use client';
import { CircleAlert, type LucideIcon } from 'lucide-react';
import { cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Label } from './input';

/**
 * One question of a form: its name, the field, a hint and what is wrong with it, tied together for screen readers.
 * The icon says at a glance what kind of answer is wanted.
 */
export function Field({
  label,
  icon: Icon,
  hint,
  error,
  required,
  id: own,
  className,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  id?: string;
  className?: string;
  children: ReactElement<{
    id?: string;
    className?: string;
    required?: boolean;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }>;
}) {
  const made = useId();
  const id = own ?? children.props.id ?? made;
  const note = error || hint ? `${id}-note` : undefined;
  return (
    <div className={className}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden className="ml-0.5 text-danger">
            *
          </span>
        )}
      </Label>
      <div className="group/field relative">
        {Icon && (
          <Icon
            aria-hidden
            className="pointer-events-none absolute top-3.5 left-3.5 z-10 size-4 text-muted transition-colors group-focus-within/field:text-accent"
          />
        )}
        {cloneElement(children, {
          id,
          required: required ?? children.props.required,
          className: cn(children.props.className, Icon && 'has-icon pl-10'),
          'aria-describedby': note,
          'aria-invalid': error ? true : children.props['aria-invalid'],
        })}
      </div>
      {note && (
        <p
          id={note}
          role={error ? 'alert' : undefined}
          className={cn('mt-1.5 flex items-start gap-1.5 text-xs', error ? 'font-medium text-danger' : 'text-muted')}
        >
          {error && <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
          {error || hint}
        </p>
      )}
    </div>
  );
}
