'use client';

import { useMemo, useState } from 'react';

import { PLANS, SUBSCRIPTION_STATUSES } from '@pms/shared';

import { formatAmount, formatDate, statusTone } from '@/lib/format';
import { usePreferences } from '@/lib/preferences';

import { Modal } from '@/components/modal';
import { SubscriptionEditor } from '@/components/subscription-editor';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  Label,
  Select,
  Skeleton,
  Table,
  Td,
  Th,
} from '@/components/ui';
import type { PlatformOrg, PlatformStats } from '@/lib/types';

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

/**
 * The platform console's Subscriptions tab: every subscription on the
 * platform in one table, with the plan mix above it. Editing opens the same
 * SubscriptionEditor the organization detail modal uses, so there is exactly
 * one form that writes a subscription row.
 */
export function PlatformSubscriptions({
  orgs,
  stats,
  loading,
  error,
  onSaved,
}: {
  orgs: PlatformOrg[];
  stats: PlatformStats | null;
  loading: boolean;
  error: string | null;
  /** Called after a successful save so the parent can reload the shared data. */
  onSaved: () => void;
}) {
  const { t, language } = usePreferences();
  const [plan, setPlan] = useState('all');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState<PlatformOrg | null>(null);

  const byPlan = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [key, count] of Object.entries(stats?.subscriptions.byPlanAndStatus ?? {})) {
      const [planId] = key.split(':');
      counts[planId] = (counts[planId] ?? 0) + count;
    }
    return counts;
  }, [stats]);

  const rows = useMemo(
    () =>
      orgs.filter((org) => {
        if (plan !== 'all' && org.subscription?.plan !== plan) return false;
        if (status !== 'all' && org.subscription?.status !== status) return false;
        return true;
      }),
    [orgs, plan, status],
  );

  return (
    <div className="space-y-4">
      {/* Plan mix: one chip per plan, click to filter. */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setPlan('all')}
          className={
            plan === 'all'
              ? 'rounded-full border border-brand-600 bg-brand-50 px-3 py-1 text-xs text-brand-800'
              : 'rounded-full border border-line px-3 py-1 text-xs text-soft'
          }
        >
          {t('common.all')}
        </button>
        {PLANS.map((planId) => (
          <button
            key={planId}
            type="button"
            onClick={() => setPlan(planId)}
            className={
              plan === planId
                ? 'rounded-full border border-brand-600 bg-brand-50 px-3 py-1 text-xs text-brand-800'
                : 'rounded-full border border-line px-3 py-1 text-xs text-soft'
            }
          >
            {t(`platform.plan.${planId}` as never)} · {byPlan[planId] ?? 0}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="sub-filter-plan">{t('platform.subscription.plan')}</Label>
          <Select
            id="sub-filter-plan"
            className="h-9 w-40"
            value={plan}
            onChange={(event) => setPlan(event.target.value)}
          >
            <option value="all">{t('common.all')}</option>
            {PLANS.map((planId) => (
              <option key={planId} value={planId}>
                {t(`platform.plan.${planId}` as never)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="sub-filter-status">{t('platform.subscription.status')}</Label>
          <Select
            id="sub-filter-status"
            className="h-9 w-40"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">{t('common.all')}</option>
            {SUBSCRIPTION_STATUSES.map((statusId) => (
              <option key={statusId} value={statusId}>
                {t(`platform.sub_status.${statusId}` as never)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState title={t('common.no_results')} description={t('platform.subscription.none')} />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <thead>
                <tr>
                  <Th>{t('platform.org.name')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.plan')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.status')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.subscription.monthly_price')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.units')}</Th>
                  <Th className="whitespace-nowrap">{t('platform.org.period_end')}</Th>
                  <Th className="whitespace-nowrap">{t('common.actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((org) => (
                  <tr key={org.id}>
                    <Td className="min-w-0">
                      <span className="block truncate font-medium text-strong">{org.name}</span>
                      <span className="block truncate text-[11px] text-muted">{org.slug}</span>
                    </Td>
                    <Td>{org.subscription ? t(`platform.plan.${org.subscription.plan}` as never) : '—'}</Td>
                    <Td>
                      {org.subscription ? (
                        <Badge className={subscriptionStatusTone(org.subscription.status)}>
                          {t(`platform.sub_status.${org.subscription.status}` as never)}
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </Td>
                    <Td className="tabular whitespace-nowrap">
                      {org.subscription?.priceMonthlyMinor
                        ? formatAmount(org.subscription.priceMonthlyMinor, org.subscription.currency, language)
                        : '—'}
                    </Td>
                    <Td className="tabular">
                      {org.counts.units}
                      {org.subscription?.unitLimit != null ? ` / ${org.subscription.unitLimit}` : ''}
                    </Td>
                    <Td className="tabular whitespace-nowrap">
                      {org.subscription?.periodEnd
                        ? formatDate(org.subscription.periodEnd, { language, calendar: 'gregorian' })
                        : '—'}
                    </Td>
                    <Td>
                      <Button variant="outline" size="sm" onClick={() => setEditing(org)}>
                        {t('common.edit')}
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardContent>
        </Card>
      )}

      {editing ? (
        <Modal
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          title={editing.name}
          description={editing.subscription ? undefined : t('platform.subscription.none')}
          width="sm:max-w-xl"
          footer={
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t('common.close')}
            </Button>
          }
        >
          <SubscriptionEditor
            organizationId={editing.id}
            subscription={editing.subscription}
            onSaved={() => {
              setEditing(null);
              onSaved();
            }}
          />
        </Modal>
      ) : null}
    </div>
  );
}
