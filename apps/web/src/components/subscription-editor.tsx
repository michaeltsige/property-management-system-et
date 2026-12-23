'use client';

import { useEffect, useState } from 'react';

import { PLAN_DEFS, PLANS, SUBSCRIPTION_STATUSES } from '@pms/shared';

import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { usePreferences } from '@/lib/preferences';

import { Alert, Button, Input, Label, Select } from '@/components/ui';
import type { Subscription } from '@/lib/types';

/**
 * The subscription editor, shared by the platform console's organization
 * detail modal and its Subscriptions tab. Billing is offline for now
 * (invoice / bank transfer), so this form IS the bill: the operator records
 * what was agreed — plan, status, unit cap, price, period — and the API
 * enforces the unit limit on every unit-creation path.
 */
export function SubscriptionEditor({
  organizationId,
  subscription,
  onSaved,
}: {
  organizationId: string;
  subscription: Subscription | null;
  onSaved?: () => void;
}) {
  const { t } = usePreferences();
  const save = useAction();

  const [form, setForm] = useState<{
    plan: string;
    status: string;
    unitLimit: string;
    price: string;
    periodEnd: string;
    notes: string;
  } | null>(null);

  // Seed the editor from the loaded subscription exactly once (the parent
  // keeps the row in view, so a null subscription means "none yet" and the
  // editor starts from the trial defaults rather than an empty shell).
  useEffect(() => {
    if (form) return;
    setForm({
      plan: subscription?.plan ?? 'trial',
      status: subscription?.status ?? 'trialing',
      unitLimit: subscription?.unitLimit == null ? String(PLAN_DEFS.trial.unitLimit ?? '') : String(subscription.unitLimit),
      price:
        subscription?.priceMonthlyMinor == null
          ? String((PLAN_DEFS.trial.suggestedMonthlyMinor ?? 0) / 100)
          : String(Number(subscription.priceMonthlyMinor) / 100),
      periodEnd: subscription?.periodEnd ?? '',
      notes: subscription?.notes ?? '',
    });
  }, [subscription, form]);

  if (!form) return null;

  async function saveSubscription() {
    if (!form) return;
    await save.run(async () => {
      await api.platformUpdateSubscription(organizationId, {
        plan: form.plan,
        status: form.status,
        unitLimit: form.unitLimit === '' ? null : Number(form.unitLimit),
        priceMonthlyMinor: form.price === '' ? null : Math.round(Number(form.price) * 100),
        periodEnd: form.periodEnd === '' ? null : form.periodEnd,
        notes: form.notes === '' ? null : form.notes,
      });
      onSaved?.();
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`sub-plan-${organizationId}`}>{t('platform.subscription.plan')}</Label>
          <Select
            id={`sub-plan-${organizationId}`}
            value={form.plan}
            onChange={(e) => {
              const plan = e.target.value;
              const limit = PLAN_DEFS[plan as keyof typeof PLAN_DEFS]?.unitLimit;
              setForm((f) =>
                f
                  ? {
                      ...f,
                      plan,
                      // Switching plans re-suggests the plan's cap and price;
                      // the operator can still override either by hand.
                      unitLimit: limit == null ? '' : String(limit),
                      price: String((PLAN_DEFS[plan as keyof typeof PLAN_DEFS]?.suggestedMonthlyMinor ?? 0) / 100),
                    }
                  : f,
              );
            }}
          >
            {PLANS.map((plan) => (
              <option key={plan} value={plan}>
                {t(`platform.plan.${plan}` as never)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`sub-status-${organizationId}`}>{t('platform.subscription.status')}</Label>
          <Select
            id={`sub-status-${organizationId}`}
            value={form.status}
            onChange={(e) => setForm((f) => (f ? { ...f, status: e.target.value } : f))}
          >
            {SUBSCRIPTION_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`platform.sub_status.${status}` as never)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor={`sub-limit-${organizationId}`}>{t('platform.subscription.unit_limit')}</Label>
          <Input
            id={`sub-limit-${organizationId}`}
            inputMode="numeric"
            value={form.unitLimit}
            onChange={(e) => setForm((f) => (f ? { ...f, unitLimit: e.target.value } : f))}
            placeholder={t('platform.subscription.unlimited')}
          />
        </div>
        <div>
          <Label htmlFor={`sub-price-${organizationId}`}>{t('platform.subscription.monthly_price')}</Label>
          <Input
            id={`sub-price-${organizationId}`}
            inputMode="decimal"
            value={form.price}
            onChange={(e) => setForm((f) => (f ? { ...f, price: e.target.value } : f))}
          />
        </div>
        <div>
          <Label htmlFor={`sub-period-end-${organizationId}`}>{t('platform.subscription.period_end')}</Label>
          <Input
            id={`sub-period-end-${organizationId}`}
            type="date"
            value={form.periodEnd}
            onChange={(e) => setForm((f) => (f ? { ...f, periodEnd: e.target.value } : f))}
          />
        </div>
      </div>
      <div>
        <Label htmlFor={`sub-notes-${organizationId}`}>{t('platform.subscription.notes')}</Label>
        <Input
          id={`sub-notes-${organizationId}`}
          value={form.notes}
          onChange={(e) => setForm((f) => (f ? { ...f, notes: e.target.value } : f))}
        />
      </div>
      {save.error ? <Alert tone="danger">{save.error}</Alert> : null}
      <div className="flex justify-end">
        <Button size="sm" disabled={save.pending} onClick={() => void saveSubscription()}>
          {t('common.save')}
        </Button>
      </div>
    </div>
  );
}
