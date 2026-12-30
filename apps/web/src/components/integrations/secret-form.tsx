'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

/** Pastes a secret SampTrek or SampCloud drew. Stored sealed; the field empties once saved and the secret is never shown again. */
export function SecretForm({
  id,
  label,
  hint,
  placeholder,
  pending,
  onSave,
}: {
  id: string;
  label: string;
  hint: string;
  placeholder?: string;
  pending: boolean;
  onSave: (secret: string) => void;
}) {
  const [value, setValue] = useState('');
  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim().length < 16) return;
        onSave(value.trim());
        setValue('');
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="off"
          minLength={16}
          maxLength={200}
          required
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
      </div>
      <p className="text-xs text-muted">{hint}</p>
    </form>
  );
}
