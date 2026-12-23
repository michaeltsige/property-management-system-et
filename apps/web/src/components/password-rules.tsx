'use client';

/**
 * Live password-rule feedback, checked entirely in the browser.
 *
 * Why this exists (owner report, 2026-12-22): the signup form only told the
 * user about the letter+number rule AFTER the whole org-creation submit, as
 * "Request validation failed — password: ...". A round trip to the server to
 * learn the password is weak is a wasted request; the rules are known.
 *
 * The three rules mirror `passwordSchema` in @pms/shared exactly (at least 10
 * characters, at least one letter, at least one number). The server-side zod
 * schema stays the gate of truth — this component only teaches the rule while
 * the user types and lets forms refuse to send requests that would fail it.
 */

const RULES = [
  { key: 'length', label: 'At least 10 characters', test: (value: string) => value.length >= 10 },
  { key: 'letter', label: 'At least one letter', test: (value: string) => /[A-Za-z]/.test(value) },
  { key: 'number', label: 'At least one number', test: (value: string) => /\d/.test(value) },
] as const;

/** Does the value satisfy every rule the server's `passwordSchema` enforces? */
export function passwordMeetsRules(value: string): boolean {
  return RULES.every((rule) => rule.test(value));
}

/**
 * The live checklist under a password field. Hidden while the field is empty
 * (the static hint is the teacher then); from the first typed character each
 * rule shows its own state, so the user is never surprised at submit time.
 * English only on purpose: it sits next to the existing English hint.
 */
export function PasswordRules({ value, id = 'password-rules' }: { value: string; id?: string }) {
  if (!value) return null;
  return (
    <ul id={id} className="mt-1 space-y-0.5" aria-label="Password requirements">
      {RULES.map((rule) => {
        const met = rule.test(value);
        return (
          <li
            key={rule.key}
            className={`flex items-center gap-1.5 text-[11px] ${
              met ? 'text-brand-700 dark:text-brand-300' : 'text-danger'
            }`}
          >
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
              {met ? (
                <path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
              ) : (
                <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="2.2" />
              )}
            </svg>
            <span>{rule.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
