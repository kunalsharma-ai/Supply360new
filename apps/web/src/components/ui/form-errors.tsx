'use client';
import { useEffect } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** What is wrong with a field, in plain words. A field may say it itself with `data-error`. */
export function errorText(el: Control) {
  const v = el.validity;
  if (el.dataset?.error) return el.dataset.error;
  if (v.valueMissing)
    return el.type === 'select-one' ? 'Choose one' : el.type === 'checkbox' ? 'Tick this to go on' : 'Fill this in';
  if (v.typeMismatch)
    return el.type === 'email'
      ? 'Enter a full address, such as name@company.com'
      : 'Enter a full address that starts with https://';
  if (v.tooShort && 'minLength' in el) return `At least ${el.minLength} characters`;
  if (v.rangeUnderflow && 'min' in el) return `${el.min} or more`;
  if (v.rangeOverflow && 'max' in el) return `${el.max} or less`;
  return el.validationMessage;
}

/**
 * Shows what is wrong under the field itself, on every form of the app, in place of the browser's bubble. The message
 * goes as soon as the field is right.
 */
export function FormErrors() {
  useEffect(() => {
    const notes = new WeakMap<Control, HTMLElement>();
    let focused = false;
    const clear = (el: Control) => {
      notes.get(el)?.remove();
      notes.delete(el);
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-errormessage');
    };
    const onInvalid = (e: Event) => {
      const el = e.target as Control;
      if (!(el instanceof HTMLElement) || !el.validity) return;
      e.preventDefault();
      if (!focused) {
        focused = true;
        el.focus();
        queueMicrotask(() => (focused = false));
      }
      let note = notes.get(el);
      if (!note?.isConnected) {
        note = document.createElement('p');
        note.className = 'field-error';
        note.setAttribute('role', 'alert');
        note.id = `error-${el.id || Math.random().toString(36).slice(2)}`;
        el.after(note);
        notes.set(el, note);
      }
      note.textContent = errorText(el);
      el.setAttribute('aria-invalid', 'true');
      el.setAttribute('aria-errormessage', note.id);
    };
    const onInput = (e: Event) => {
      const el = e.target as Control;
      if (notes.has(el) && el.validity.valid) clear(el);
    };
    document.addEventListener('invalid', onInvalid, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    return () => {
      document.removeEventListener('invalid', onInvalid, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
    };
  }, []);
  return null;
}
