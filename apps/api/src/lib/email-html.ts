/**
 * HTML email layout for transactional mail (invites, verification codes,
 * password resets).
 *
 * The translated plain text stays the text/plain part (unchanged behaviour);
 * this module wraps the same content in a structured, email-client-safe HTML
 * part. Design: a light paper card that is mostly neutral, with the brand used
 * sparingly — the app name in deep green, one gold rule and the gold action
 * button. Everything is table-based with inline styles because Gmail/Outlook
 * strip <style> blocks, and every interpolated string is HTML-escaped before
 * it touches the template.
 */

/** Design tokens (apps/web globals.css), muted for mail clients. */
const GREEN = '#175343'; // brand-700 — the app name only
const GOLD = '#d29a17'; // gold-500 — the top rule and the action button
const GOLD_TEXT = '#241a04'; // near-black on gold, ~9:1 (AA for bold text)
const INK = '#141b18';
const BODY = '#454f4a';
const MUTED = '#5c6660';
const FAINT = '#8a857c';
const URL = '#a9a49b';
const HAIRLINE = '#e7e3da';
const FOOTER_LINE = '#efede7';
const CANVAS = '#f6f5f1';

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;

export interface EmailHtmlParams {
  /** The subject line doubles as the card heading. */
  heading: string;
  /** One or two short paragraphs under the heading. */
  paragraphs: string[];
  /** A big, letter-spaced verification/reset code block. */
  code?: string;
  /** Small uppercase caption above the code block (the code-primary layout). */
  codeCaption?: string;
  /** Sentence introducing a fallback code block (the button-primary layout). */
  codeIntro?: string;
  /** Primary action button (invite link, prefilled verify/reset page). */
  cta?: { label: string; href: string };
  /** Plain-text URL under the button, for clients that block buttons. */
  fallbackLink?: { caption: string; href: string };
  /** Expiry / ignore-this-email note at the bottom of the card. */
  note?: string;
  /** Localized footer line ("This is an automated message from {appName}."). */
  footer?: string;
  appName: string;
  /**
   * Which proof leads: 'code' (verification: chip above the fold, button
   * after) or 'cta' (password reset: the single-use link button first, code
   * chip demoted to a fallback). Defaults to 'code'.
   */
  primary?: 'code' | 'cta';
}

export function renderEmailHtml(params: EmailHtmlParams): string {
  const paragraphs = params.paragraphs
    .filter((paragraph) => paragraph.trim().length > 0)
    .map(
      (paragraph) =>
        `<tr><td style="padding:0 28px 14px 28px;font-family:${FONT};font-size:15px;line-height:1.55;color:${BODY};">${escapeHtml(paragraph)}</td></tr>`,
    )
    .join('');

  const codeBlock =
    params.code && params.primary !== 'cta'
      ? `<tr><td style="padding:6px 28px 18px 28px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center">
    <p style="margin:0 0 8px 0;font-family:${FONT};font-size:12px;letter-spacing:0.4px;text-transform:uppercase;color:${MUTED};">${escapeHtml(params.codeCaption ?? 'Your code')}</p>
    <div style="display:inline-block;padding:14px 28px;background:#f4f2ec;border:1px solid ${HAIRLINE};border-radius:10px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:30px;font-weight:700;letter-spacing:10px;text-indent:10px;color:${INK};">${escapeHtml(params.code)}</div>
  </td></tr></table>
</td></tr>`
      : '';

  const codeFallbackBlock =
    params.code && params.primary === 'cta'
      ? `<tr><td style="padding:6px 28px 16px 28px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fafaf8;border:1px solid ${FOOTER_LINE};border-radius:10px;">
    <tr><td style="padding:12px 16px;font-family:${FONT};font-size:13px;line-height:1.5;color:${MUTED};">
      ${params.codeIntro ? `${escapeHtml(params.codeIntro)}<br>` : ''}
      <span style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:22px;font-weight:700;letter-spacing:7px;text-indent:7px;color:${INK};white-space:nowrap;">${escapeHtml(params.code)}</span>
    </td></tr>
  </table>
</td></tr>`
      : '';

  // The action button, centered under the text: the code chips above are
  // centered, so a left-aligned CTA read as a bug (owner report, 2026-12-22).
  // The td carries align="center" (the legacy attribute every client honors)
  // and the inner table adds margin:0 auto for clients that ignore align.
  const ctaBlock = params.cta
    ? `<tr><td align="center" style="padding:12px 28px 20px 28px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;"><tr><td align="center" bgcolor="${GOLD}" style="border-radius:8px;">
    <a href="${escapeHtml(params.cta.href)}" style="display:inline-block;padding:14px 32px;font-family:${FONT};font-size:15px;font-weight:700;letter-spacing:0.2px;color:${GOLD_TEXT};text-decoration:none;border-radius:8px;mso-padding-alt:14px 32px;">${escapeHtml(params.cta.label)}</a>
  </td></tr></table>
</td></tr>`
    : '';

  const fallbackBlock = params.fallbackLink
    ? `<tr><td style="padding:0 28px 14px 28px;font-family:${FONT};font-size:12px;line-height:1.5;color:${FAINT};">
  ${escapeHtml(params.fallbackLink.caption)}<br>
  <span style="color:${URL};word-break:break-all;">${escapeHtml(params.fallbackLink.href)}</span>
</td></tr>`
    : '';

  const noteBlock = params.note
    ? `<tr><td style="padding:2px 28px 20px 28px;font-family:${FONT};font-size:13px;line-height:1.55;color:${MUTED};">${escapeHtml(params.note)}</td></tr>`
    : '';

  // Button-primary emails lead with the CTA and demote the code to a fallback;
  // code-primary emails keep the chip above the fold and the button after it.
  const bodyRows =
    params.primary === 'cta'
      ? `${paragraphs}${ctaBlock}${codeFallbackBlock}${fallbackBlock}${noteBlock}`
      : `${paragraphs}${codeBlock}${ctaBlock}${fallbackBlock}${noteBlock}`;

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(params.heading)}</title></head>
<body style="margin:0;padding:0;background:${CANVAS};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${CANVAS};">
<tr><td align="center" style="padding:32px 12px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${HAIRLINE};border-radius:14px;overflow:hidden;">
    <tr><td style="height:3px;line-height:3px;font-size:0;background:${GOLD};">&nbsp;</td></tr>
    <tr><td style="padding:22px 28px 4px 28px;">
      <span style="font-family:${FONT};font-size:13px;font-weight:700;letter-spacing:0.6px;color:${GREEN};">${escapeHtml(params.appName)}</span>
    </td></tr>
    <tr><td style="height:12px;line-height:12px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:0 28px 14px 28px;font-family:${FONT};font-size:20px;font-weight:700;line-height:1.3;color:${INK};">${escapeHtml(params.heading)}</td></tr>
    ${bodyRows}
    <tr><td style="height:8px;line-height:8px;font-size:0;">&nbsp;</td></tr>
    <tr><td style="padding:14px 28px;border-top:1px solid ${FOOTER_LINE};font-family:${FONT};font-size:12px;line-height:1.5;color:${FAINT};">
      ${escapeHtml(params.footer ?? `This is an automated message from ${params.appName}.`)}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
