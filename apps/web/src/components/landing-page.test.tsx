/**
 * The marketing page: the sections the owner's reference design specifies, the
 * figures the repo actually defines, and the copy rules (no em dashes, prices
 * from PLAN_DEFS, months from the calendar package).
 */

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LandingPage } from './landing-page';

const textOf = (container: HTMLElement) => container.textContent ?? '';

describe('LandingPage', () => {
  it('renders the hero with the rent-roll exhibit', () => {
    render(<LandingPage />);
    expect(screen.getByText('Property management that keeps Ethiopian time.')).toBeTruthy();
    expect(screen.getByText('Collected this month')).toBeTruthy();
    expect(screen.getByText(/Br 27,500/)).toBeTruthy();
    expect(screen.getByText(/Free trial: up to 10 units, no card required/)).toBeTruthy();
    // The subdomain promise, with the deployment's real root domain.
    expect(screen.getAllByText(/bole\.localhost/).length).toBeGreaterThan(0);
  });

  it("lists the twelve billed months, Ge'ez first, English beneath — no Pagume column", () => {
    const { container } = render(<LandingPage />);
    const text = textOf(container);
    for (const name of ['መስከረም', 'ታኅሣሥ', 'ነሐሴ', 'Meskerem', 'Tahsas', 'Nehase']) {
      expect(text).toContain(name);
    }
    // Pagume rides free with Nehasse and is never a schedule column of its own.
    expect(text).not.toContain('ጳጉሜን');
    expect(text).not.toContain('Pagume');
    // The exhibit's month must match the Ge'ez month the Ge'ez name refers to.
    expect(screen.getByText('Tahsas 2019')).toBeTruthy();
  });

  it('prices the plans from PLAN_DEFS', () => {
    render(<LandingPage />);
    expect(screen.getByText('Br 1,500')).toBeTruthy();
    expect(screen.getByText('Br 4,000')).toBeTruthy();
    // "Br 9,000" is also a sample rent figure in the building exhibit.
    expect(screen.getAllByText('Br 9,000').length).toBeGreaterThan(0);
    expect(screen.getByText('Free')).toBeTruthy();
    expect(screen.getAllByText(/Up to \d+ units|Unlimited units/).length).toBeGreaterThanOrEqual(4);
  });

  it('keeps the product promises honest', () => {
    const { container } = render(<LandingPage />);
    const text = textOf(container);
    // The mockup asked for a "60-day trial"; the subscription model has no
    // trial period, so the page must not promise one.
    expect(text).not.toContain('60-day');
    expect(text).not.toContain('60 day');
  });

  it('follows the copy rules: no em or en dashes anywhere', () => {
    const { container } = render(<LandingPage />);
    const text = textOf(container);
    expect(text).not.toContain('—');
    expect(text).not.toContain('–');
  });

  it('opens the doors: signup, sign-in, and tenant portal', () => {
    render(<LandingPage />);
    const registerLinks = screen.getAllByRole('link', { name: /Start the free trial/ });
    expect(registerLinks.length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Tenant portal' })).toBeTruthy();
    expect(screen.getByText('© 2026 Rentalo')).toBeTruthy();
  });

  it('shows a columned footer with no personal email on the page', () => {
    const { container } = render(<LandingPage />);
    const footer = container.querySelector('footer');
    expect(footer).toBeTruthy();
    // Brand with tagline, Product and Account columns, and a copyright bar.
    expect(footer?.textContent).toContain('Rent rolls, receipts and reminders, billed by the Ethiopian month.');
    expect(footer?.textContent).toContain('Product');
    expect(footer?.textContent).toContain('Account');
    expect(footer?.textContent).toContain('Staff sign in');
    expect(footer?.textContent).toContain('Tenant portal');
    expect(footer?.textContent).toContain('Start free trial');
    expect(footer?.textContent).toContain('© 2026 Rentalo');
    expect(footer?.textContent).toContain('Built in Addis Ababa, Ethiopia');
    expect(screen.getByRole('navigation', { name: 'Product' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Account' })).toBeTruthy();
    // The owner's personal email must not be rendered as text anywhere on the
    // marketing page (the pricing enquiry buttons keep their mailto href).
    expect(footer?.textContent).not.toContain('michaeltsige11@gmail.com');
    expect(container.textContent).not.toContain('michaeltsige11@gmail.com');
  });

  it('carries the real Rentalo mark on the masthead and the tenant receipt', () => {
    render(<LandingPage />);
    // The masthead brand link is the logo image (light variant on the dark
    // rail), not a text wordmark.
    const masthead = screen.getByRole('banner');
    const mastheadLogo = within(masthead).getByAltText('Rentalo');
    expect(mastheadLogo).toHaveAttribute('src', '/brand/rentalo-mark-light.svg');
    // The tenant's ticket header carries the same real mark.
    const receiptHeader = screen.getByText('Receipt R-2019-1204').parentElement;
    expect(receiptHeader).toBeTruthy();
    expect(within(receiptHeader as HTMLElement).getByAltText('Rentalo')).toHaveAttribute(
      'src',
      '/brand/rentalo-mark-light.svg',
    );
  });

  it('answers the six questions', () => {
    const { container } = render(<LandingPage />);
    const faq = screen.getByText('Questions').closest('section') ?? container;
    const summaries = (faq as HTMLElement).querySelectorAll('summary');
    expect(summaries.length).toBe(6);
    expect((faq as HTMLElement).textContent).toContain('Do we get our own web address?');
  });
});
