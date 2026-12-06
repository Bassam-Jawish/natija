import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge class names; later Tailwind classes win over earlier conflicting ones. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Reading direction for a short mixed text such as a reference range: right to left when it
 * starts with an Arabic word ("صائم: 70 – 99"), left to right when it starts with a number, a
 * sign or a Latin word ("< 0.40 (سالب)", "T1: 0.1 – 2.5"), so a "<" is never mirrored.
 */
export function textDir(text: string | null | undefined): 'rtl' | 'ltr' {
  const first = /[\p{L}\p{N}<>≤≥]/u.exec(text ?? '')?.[0] ?? '';
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(first) ? 'rtl' : 'ltr';
}

/** Random key for idempotent requests (payments, results). */
export function idempotencyKey(): string {
  return crypto.randomUUID();
}

export function safeStorage() {
  return {
    get(key: string): string | null {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key: string, value: string) {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* storage unavailable */
      }
    },
  };
}
