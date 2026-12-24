'use client';

/**
 * Platform console — the SaaS operator's single screen.
 *
 * Everything here is cross-organization by definition, so it lives outside the
 * normal permission matrix: the API gates each route behind `isPlatformAdmin`
 * (re-read from the database on every request), and this page additionally
 * checks the flag client-side so a non-operator who types the URL lands back
 * on the dashboard instead of staring at a table of 403s.
 *
 * Three tabs (owner request, 2026-12-23: "a comprehensive admin page" for
 * every organization and subscription, with the Translation Manager moved
 * here from the organization section so one set of translations serves the
 * whole project):
 * - Organizations — headline numbers, the customer table, lifecycle actions;
 * - Subscriptions — every subscription row in one place with a shared editor;
 * - Translations — the platform-wide override manager.
 *
 * Lifecycle actions are deliberately two-step where the damage is one-way:
 * suspending is a click with a confirm, closing (final) is a separate button
 * that only appears for an already-suspended organization, mirroring the API's
 * state machine.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import { formatAmount, formatDate, statusTone } from '@/lib/format';
import { currentHost } from '@/lib/host';
import { useAction, useAsync, type AsyncState } from '@/lib/hooks';
import { usePreferences } from '@/lib/preferences';
import { cn } from '@/lib/utils';

import { PageHeader } from '@/components/app-shell';
import { Modal } from '@/components/modal';
import { PlatformSubscriptions } from '@/components/platform-subscriptions';
import { SubscriptionEditor } from '@/components/subscription-editor';
import { TranslationManager } from '@/components/translation-manager';
import type { PlatformOrg } from '@/lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Input,
  Label,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';

type Tab = 'organizations' | 'subscriptions' | 'translations';

const TABS: { id: Tab; labelKey: string }[] = [
  { id: 'organizations', labelKey: 'platform.tab.organizations' },
  { id: 'subscriptions', labelKey: 'platform.tab.subscriptions' },
  { id: 'translations', labelKey: 'platform.tab.translations' },
];

function orgStatusTone(status: string): string {
  switch (status) {
    case 'active':
      return statusTone.active;
    case 'suspended':
      return statusTone.overdue;
    case 'closed':
      return 'bg-wash-strong text-body';
    default:
      return statusTone.draft;
  }
}

function subscriptionStatusTone(status: string): string {
  switch (status) {
    case 'active':
      return statusTone.active;
    case 'trialing':
      return statusTone.assigned;
    case 'past_due':
      return statusTone.overdue;
    case 'cancelled':
      return statusTone.terminated;
    default:
      return statusTone.draft;
  }
}

export default function PlatformPage() {
  const router = useRouter();
  const { t, session, ready } = usePreferences();

  // Staff shell already bounces tenants; this additionally bounces staff who
  // are not platform operators (the API would 403 every call anyway). On the
  // console's own host (admin.ROOT_DOMAIN) the exit is its login — /dashboard
  // there would only be redirected straight back here by the middleware.
  useEffect(() => {
    if (!ready) return;
    if (!session) router.replace('/login');
    else if (session.user.isPlatformAdmin !== true) {
      router.replace(currentHost().kind === 'platform' ? '/login' : '/dashboard');
    }
  }, [ready, session, router]);

  // The tab lives in the URL (?tab=) so a refresh or a shared link reopens
  // the same view. window.location on purpose (house pattern, see
  // useAutoOpenModal): no useSearchParams, no Suspense tax.
  const [tab, setTab] = useState<Tab>('organizations');
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (requested && TABS.some((entry) => entry.id === requested)) setTab(requested);
  }, []);
  function switchTab(next: Tab) {
    setTab(next);
    router.replace(next === 'organizations' ? '/platform' : `/platform?tab=${next}`, { scroll: false });
  }

  const [search, setSearch] = useState('');
  const stats = useAsync(() => api.platformStats(), []);
  const orgs = useAsync(() => api.platformOrgs(search || undefined), [search]);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmSuspend, setConfirmSuspend] = useState<PlatformOrg | null>(null);
  const [suspendReason, setSuspendReason] = useState('');

  const lifecycle = useAction();

  if (!ready || !session || session.user.isPlatformAdmin !== true) {
    return <div className="p-6 text-sm text-muted">{t('common.loading')}</div>;
  }

  async function setStatus(org: PlatformOrg, status: 'active' | 'suspended' | 'closed', reason?: string) {
    await lifecycle.run(async () => {
      await api.platformSetOrgStatus(org.id, { status, reason });
      setConfirmSuspend(null);
      setSuspendReason('');
      orgs.reload();
      stats.reload();
    });
  }

  const byStatus = stats.data?.organizations.byStatus ?? {};

  return (
    <div className="space-y-5">
      <PageHeader titleKey="platform.title" description={t('platform.description')} />

      {lifecycle.error ? <Alert tone="danger">{lifecycle.error}</Alert> : null}

      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={t('platform.title')}>
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={tab === entry.id}
            onClick={() => switchTab(entry.id)}
            className={cn(
              'rounded-full border px-4 py-1.5 text-sm',
              tab === entry.id
                ? 'border-brand-600 bg-brand-50 font-medium text-brand-800'
                : 'border-line text-soft hover:text-strong',
            )}
          >
            {t(entry.labelKey as never)}
          </button>
        ))}
      </div>

      {tab === 'organizations' ? (
        <OrganizationsTab
          statsLoading={stats.loading}
          byStatus={byStatus}
          stats={stats.data}
          orgs={orgs}
          search={search}
          onSearch={setSearch}
          onSuspend={setConfirmSuspend}
          onDetails={setDetailId}
          onStatus={setStatus}
        />
      ) : tab === 'subscriptions' ? (
        <PlatformSubscriptions
          orgs={orgs.data?.organizations ?? []}
          stats={stats.data ?? null}
          loading={orgs.loading}
          error={orgs.error ?? null}
          onSaved={() => {
            orgs.reload();
            stats.reload();
          }}
        />
      ) : (
        <TranslationManager />
      )}

      {/* Suspend: confirm + reason, because it kicks every user out at once. */}
      <Modal
        open={confirmSuspend !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmSuspend(null);
        }}
        title={t('platform.suspend_title')}
        description={t('platform.suspend_hint', { name: confirmSuspend?.name ?? '' })}
        width="sm:max-w-lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmSuspend(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={lifecycle.pending}
              onClick={() => {
                if (confirmSuspend) void setStatus(confirmSuspend, 'suspended', suspendReason || undefined);
              }}
            >
              {t('platform.action.suspend')}
            </Button>
          </>
        }
      >
        <Label htmlFor="suspend-reason">{t('platform.suspend_reason')}</Label>
        <Input
          id="suspend-reason"
          value={suspendReason}
          onChange={(e) => setSuspendReason(e.target.value)}
          placeholder={t('platform.suspend_reason_placeholder')}
        />
      </Modal>

      {detailId ? (
        <OrgDetailModal
          organizationId={detailId}
          onClose={() => {
            setDetailId(null);
            orgs.reload();
            stats.reload();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * The Organizations tab: the platform's headline numbers, the full customer
 * table (searchable — the API has always supported ?search=), and lifecycle
 * actions per row.
 */
function OrganizationsTab({
  statsLoading,
  byStatus,
  stats,
  orgs,
  search,
  onSearch,
  onSuspend,
  onDetails,
  onStatus,
}: {
  statsLoading: boolean;
  byStatus: Record<string, number>;
  stats: Awaited<ReturnType<typeof api.platformStats>> | null;
  orgs: AsyncState<{ organizations: PlatformOrg[]; total: number }>;
  search: string;
  onSearch: (value: string) => void;
  onSuspend: (org: PlatformOrg) => void;
  onDetails: (id: string) => void;
  onStatus: (org: PlatformOrg, status: 'active' | 'suspended' | 'closed') => void;
}) {
  const { t, language } = usePreferences();
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'closed'>('all');

  const visible = (orgs.data?.organizations ?? []).filter(
    (org) => statusFilter === 'all' || org.status === statusFilter,
  );

  return (
    <>
      {/* Headline numbers: how many customers, on which plans, what they owe us. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card>
          <CardContent className="py-4">
            <p className="text-[11px] text-muted">{t('platform.stats.orgs')}</p>
            <p className="mt-1 text-2xl font-semibold tabular text-strong">
              {statsLoading ? '…' : stats?.organizations.total ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-muted tabular">
              {t('platform.stats.new_30d', { count: String(stats?.organizations.newLast30Days ?? 0) })}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-[11px] text-muted">{t('platform.stats.mrr')}</p>
            <p className="mt-1 text-2xl font-semibold tabular text-strong">
              {statsLoading ? '…' : formatAmount(stats?.mrrMinor ?? '0', 'ETB', language)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">{t('platform.stats.mrr_hint')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-[11px] text-muted">{t('platform.stats.units')}</p>
            <p className="mt-1 text-2xl font-semibold tabular text-strong">
              {statsLoading ? '…' : stats?.portfolio.units ?? 0}
            </p>
            <p className="mt-0.5 text-[11px] text-muted tabular">
              {t('platform.stats.suspended', { count: String(byStatus.suspended ?? 0) })}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-[11px] text-muted">{t('platform.stats.tenants')}</p>
            <p className="mt-1 text-2xl font-semibold tabular text-strong">
              {statsLoading ? '…' : stats?.portfolio.tenants ?? 0}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="py-4">
            <p className="text-[11px] text-muted">{t('platform.stats.active_leases')}</p>
            <p className="mt-1 text-2xl font-semibold tabular text-strong">
              {statsLoading ? '…' : stats?.portfolio.activeLeases ?? 0}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {(['all', 'active', 'suspended', 'closed'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs',
                statusFilter === status
                  ? 'border-brand-600 bg-brand-50 text-brand-800'
                  : 'border-line text-soft',
              )}
            >
              {status === 'all' ? t('common.all') : t(`platform.org_status.${status}` as never)}
            </button>
          ))}
        </div>
        <Input
          aria-label={t('common.search')}
          placeholder={t('common.search')}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="h-9 w-56"
        />
      </div>

      {orgs.loading ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : orgs.error ? (
        <Alert tone="danger">{orgs.error}</Alert>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState title={t('common.no_results')} description={t('platform.description')} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <thead>
                <tr>
                  <Th>{t('platform.org.name')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.status')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.plan')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.units')}</Th>
                  <Th className="whitespace-nowrap">{t('nav.tenants')}</Th>
                  <Th className="whitespace-nowrap">{t('org.team')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.created')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.period_end')}</Th>
                  <Th className="whitespace-nowrap">{t('common.actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {visible.map((org) => (
                  <tr key={org.id}>
                    <Td className="min-w-0">
                      <span className="block truncate font-medium text-strong">{org.name}</span>
                      <span className="block truncate text-[11px] text-muted">{org.slug}</span>
                    </Td>
                    <Td>
                      <Badge className={orgStatusTone(org.status)}>
                        {t(`platform.org_status.${org.status}` as never)}
                      </Badge>
                    </Td>
                    <Td>
                      {org.subscription ? (
                        <span className="flex flex-col gap-1">
                          <span className="text-sm text-strong">
                            {t(`platform.plan.${org.subscription.plan}` as never)}
                          </span>
                          <Badge className={subscriptionStatusTone(org.subscription.status)}>
                            {t(`platform.sub_status.${org.subscription.status}` as never)}
                          </Badge>
                        </span>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td className="tabular">
                      {org.counts.units}
                      {org.subscription?.unitLimit != null ? ` / ${org.subscription.unitLimit}` : ''}
                    </Td>
                    <Td className="tabular">{org.counts.tenants}</Td>
                    <Td className="tabular">{org.counts.members}</Td>
                    <Td className="tabular whitespace-nowrap">
                      {formatDate(org.createdAt, { language, calendar: 'gregorian' })}
                    </Td>
                    <Td className="tabular whitespace-nowrap">
                      {org.subscription?.periodEnd
                        ? formatDate(org.subscription.periodEnd, { language, calendar: 'gregorian' })
                        : '—'}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => onDetails(org.id)}>
                          {t('platform.action.details')}
                        </Button>
                        {org.status === 'active' ? (
                          <Button variant="outline" size="sm" onClick={() => onSuspend(org)}>
                            {t('platform.action.suspend')}
                          </Button>
                        ) : org.status === 'suspended' ? (
                          <Button variant="outline" size="sm" onClick={() => onStatus(org, 'active')}>
                            {t('platform.action.activate')}
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}

/**
 * One customer, fully expanded: members, recent money, recent activity and
 * the subscription editor. The lifecycle buttons live in the modal footer so
 * the table row stays light.
 */
function OrgDetailModal({ organizationId, onClose }: { organizationId: string; onClose: () => void }) {
  const { t, language } = usePreferences();
  const detail = useAsync(() => api.platformOrg(organizationId), [organizationId]);

  const org = detail.data?.organization ?? null;
  const subscription = org?.subscription ?? null;

  const lifecycle = useAction();

  async function setStatus(status: 'active' | 'suspended' | 'closed') {
    if (!org) return;
    await lifecycle.run(async () => {
      await api.platformSetOrgStatus(org.id, { status });
      detail.reload();
    });
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={org?.name ?? '…'}
      description={org ? `${org.slug} · ${t(`platform.org_status.${org.status}` as never)}` : undefined}
      width="sm:max-w-2xl"
      footer={
        org ? (
          <>
            {org.status === 'active' ? (
              <Button variant="destructive" disabled={lifecycle.pending} onClick={() => void setStatus('suspended')}>
                {t('platform.action.suspend')}
              </Button>
            ) : org.status === 'suspended' ? (
              <>
                <Button variant="outline" disabled={lifecycle.pending} onClick={() => void setStatus('closed')}>
                  {t('platform.action.close')}
                </Button>
                <Button disabled={lifecycle.pending} onClick={() => void setStatus('active')}>
                  {t('platform.action.activate')}
                </Button>
              </>
            ) : null}
            <Button variant="ghost" onClick={onClose}>
              {t('common.close')}
            </Button>
          </>
        ) : null
      }
    >
      {detail.loading ? (
        <Skeleton className="h-40 w-full" />
      ) : detail.error ? (
        <Alert tone="danger">{detail.error}</Alert>
      ) : org ? (
        <div className="space-y-5">
          {lifecycle.error ? <Alert tone="danger">{lifecycle.error}</Alert> : null}

          <div className="grid grid-cols-3 gap-3 text-sm">
            <div>
              <p className="text-[11px] text-muted">{t('platform.org.units')}</p>
              <p className="tabular font-medium text-strong">{org.counts.units}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted">{t('nav.tenants')}</p>
              <p className="tabular font-medium text-strong">{org.counts.tenants}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted">{t('nav.leases')}</p>
              <p className="tabular font-medium text-strong">{org.counts.leases}</p>
            </div>
          </div>

          {/* Subscription editor: billing is offline for now, so this form IS
              the bill. Shared with the Subscriptions tab. */}
          <div className="space-y-3 rounded-lg border border-line p-3">
            <p className="text-sm font-medium text-strong">{t('platform.subscription.title')}</p>
            {subscription ? null : (
              <p className="text-sm text-muted">{t('platform.subscription.none')}</p>
            )}
            <SubscriptionEditor
              organizationId={org.id}
              subscription={subscription}
              onSaved={detail.reload}
            />
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-strong">{t('platform.org.members')}</p>
            <ul className="space-y-1">
              {org.members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="text-strong">{member.fullName}</span>{' '}
                    <span className="text-muted">({member.email})</span>
                  </span>
                  <Badge tone="neutral">{t(`role.${member.role}` as never)}</Badge>
                </li>
              ))}
            </ul>
          </div>

          {org.recentPayments.length > 0 ? (
            <div>
              <p className="mb-1.5 text-sm font-medium text-strong">{t('platform.org.recent_payments')}</p>
              <ul className="space-y-1">
                {org.recentPayments.map((payment) => (
                  <li key={payment.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted">{formatDate(payment.paidAt, { language, calendar: 'gregorian' })}</span>
                    <span className="tabular text-strong">
                      {formatAmount(payment.amountMinor, payment.currency, language)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {org.recentAudit.length > 0 ? (
            <div>
              <p className="mb-1.5 text-sm font-medium text-strong">{t('platform.org.recent_audit')}</p>
              <ul className="space-y-1">
                {org.recentAudit.map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted">
                      {entry.action} · {entry.entityType}
                    </span>
                    <span className="text-muted tabular">
                      {formatDate(entry.createdAt, { language, calendar: 'gregorian' })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
