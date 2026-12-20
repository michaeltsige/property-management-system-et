/**
 * Organization settings and membership management.
 *
 * Settings are stored as individual rows so that every change is a data edit with
 * an audit trail, and so the tax/legal values required by the brief never live in
 * code. Reads fall back to `DEFAULT_ORG_SETTINGS` for keys that have not been set.
 */

import type { PrismaClient } from '@prisma/client';

import {
  DEFAULT_ORG_SETTINGS,
  PAYMENT_GATEWAY_SETTING_KEY,
  STAFF_ROLES,
  type Role,
  type UpdateOrganizationSettings,
} from '@pms/shared';
import type { LanguageCode } from '@pms/calendar';
import { createTranslator } from '@pms/i18n';

import { organizationWebUrl, webAppOrigin } from '../config.js';
import { conflict, notFound } from '../lib/errors.js';
import { generateRefreshToken, hashPassword } from '../lib/crypto.js';
import { getEmailProvider } from '../providers/email/index.js';
import { renderEmailHtml } from '../lib/email-html.js';
import { logger } from '../lib/logger.js';
import { recordAudit } from './audit.js';

/** Invitation tokens use the same shape as refresh tokens: opaque, stored hashed. */
function generateInviteToken(): { token: string; hash: string } {
  return generateRefreshToken();
}

const EMAIL_LOCALES: Record<string, string> = { en: 'en', am: 'am-ET', om: 'om-ET', ti: 'ti-ET' };

export interface InviteEmailDelivery {
  emailed: boolean;
  emailError?: string;
}

/**
 * Email the accept-invite link to the invitee. A provider failure never fails
 * the invite: the single-use token is still returned to the inviter (the team
 * screen shows it for hand-over), and the delivery outcome rides along in the
 * response so the UI can say whether the email went out.
 */
export async function deliverInviteEmail(params: {
  to: string;
  token: string;
  role: Role;
  expiresAt: Date;
  organizationName: string;
  /**
   * The organization's workspace address label: the emailed button opens the
   * organization's own host (`slug.ROOT_DOMAIN/accept-invite`), so the invitee
   * verifies and signs in with their session cookie already on the right
   * jar. Omitted (apex link) by callers without a slug.
   */
  organizationSlug?: string;
  inviterName: string;
  language: string;
}): Promise<InviteEmailDelivery> {
  const language = (params.language as LanguageCode) ?? 'en';
  const translator = createTranslator({ language });
  const origin = params.organizationSlug
    ? organizationWebUrl(params.organizationSlug)
    : webAppOrigin();
  const link = `${origin}/accept-invite?token=${encodeURIComponent(params.token)}`;
  const expiresAt = new Intl.DateTimeFormat(EMAIL_LOCALES[language] ?? 'en', {
    dateStyle: 'medium',
  }).format(params.expiresAt);
  const roleLabel = translator.t(params.role === 'owner_admin' ? 'role.owner_admin' : 'role.manager');

  try {
    // Formatted HTML part (the branded invite card): the plain-text body below
    // stays the .body template for text-only clients.
    const html = renderEmailHtml({
      heading: translator.t('email.invite.subject', { organizationName: params.organizationName }),
      paragraphs: [
        translator.t('email.invite.intro', {
          inviterName: params.inviterName,
          organizationName: params.organizationName,
          appName: translator.t('app.name'),
          role: roleLabel,
        }),
      ],
      cta: { label: translator.t('email.invite.cta'), href: link },
      fallbackLink: { caption: translator.t('email.link_fallback'), href: link },
      note: translator.t('email.invite.expiry', { expiresAt }),
      footer: translator.t('email.footer_automated', { appName: translator.t('app.name') }),
      appName: translator.t('app.name'),
    });
    const result = await getEmailProvider().send({
      to: params.to,
      language,
      templateKey: 'email.invite.body',
      values: {
        inviterName: params.inviterName,
        organizationName: params.organizationName,
        appName: translator.t('app.name'),
        role: roleLabel,
        link,
        expiresAt,
      },
      subjectKey: 'email.invite.subject',
      subjectValues: { organizationName: params.organizationName },
      html,
    });
    if (result.status === 'sent') return { emailed: true };
    logger.warn({ to: params.to, detail: result.detail }, 'invite email was not delivered');
    return { emailed: false, emailError: result.detail };
  } catch (error) {
    logger.warn({ to: params.to, err: error }, 'invite email send failed');
    return { emailed: false, emailError: String(error) };
  }
}

export type ResolvedSettings = typeof DEFAULT_ORG_SETTINGS & Record<string, unknown>;

export async function getOrganization(prisma: PrismaClient, organizationId: string) {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
  });
  if (!organization) throw notFound('Organization not found');
  return organization;
}

export async function getSettings(prisma: PrismaClient, organizationId: string): Promise<ResolvedSettings> {
  const [organization, rows] = await Promise.all([
    getOrganization(prisma, organizationId),
    prisma.organizationSetting.findMany({ where: { organizationId } }),
  ]);

  const fromRows: Record<string, unknown> = {};
  for (const row of rows) {
    // The payment gateway row holds encrypted merchant credentials and has its
    // own masked endpoints — it must never ride along with generic settings.
    if (row.key === PAYMENT_GATEWAY_SETTING_KEY) continue;
    fromRows[row.key] = row.value;
  }

  return {
    ...DEFAULT_ORG_SETTINGS,
    ...fromRows,
    // These three live on the organization row itself, not in the settings table.
    currency: organization.currency,
    defaultCalendar: organization.calendar,
    defaultLanguage: organization.language,
  } as ResolvedSettings;
}

export async function updateSettings(
  prisma: PrismaClient,
  params: { organizationId: string; actorUserId: string; patch: UpdateOrganizationSettings },
) {
  const { organizationId, actorUserId, patch } = params;

  return prisma.$transaction(async (tx) => {
    const before = await getSettings(tx as unknown as PrismaClient, organizationId);

    const organizationFields: Record<string, unknown> = {};
    if (patch.currency) organizationFields.currency = patch.currency;
    if (patch.defaultCalendar) organizationFields.calendar = patch.defaultCalendar;
    if (patch.defaultLanguage) organizationFields.language = patch.defaultLanguage;
    if (Object.keys(organizationFields).length > 0) {
      await tx.organization.update({ where: { id: organizationId }, data: organizationFields });
    }

    const settingEntries = Object.entries(patch).filter(
      ([key]) => !['currency', 'defaultCalendar', 'defaultLanguage'].includes(key),
    );
    for (const [key, value] of settingEntries) {
      if (value === undefined) continue;
      await tx.organizationSetting.upsert({
        where: { organizationId_key: { organizationId, key } },
        create: { organizationId, key, value: value as never, updatedById: actorUserId },
        update: { value: value as never, updatedById: actorUserId },
      });
    }

    const after = await getSettings(tx as unknown as PrismaClient, organizationId);

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: 'update',
      entityType: 'OrganizationSetting',
      entityId: organizationId,
      before: before as unknown as Record<string, unknown>,
      after: after as unknown as Record<string, unknown>,
    });

    return after;
  });
}

/**
 * The team list is staff-only: tenants have their own section (and their own
 * portal), so portal enrollments must not surface here as fake "members".
 */
export async function listMembers(prisma: PrismaClient, organizationId: string) {
  const members = await prisma.membership.findMany({
    where: { organizationId, role: { in: [...STAFF_ROLES] } },
    include: { user: true },
    orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
  });

  return members.map((membership) => ({
    id: membership.id,
    userId: membership.userId,
    email: membership.user.email,
    fullName: membership.user.fullName,
    role: membership.role,
    status: membership.status,
    lastLoginAt: membership.user.lastLoginAt,
    createdAt: membership.createdAt,
  }));
}

/**
 * Invite a user by email.
 *
 * If the person already has an account they are attached to this organization; if
 * not, a placeholder account is created with a random unusable password. Either
 * way the membership starts as `invited` and the invitee activates it by
 * redeeming the returned single-use token (POST /auth/accept-invite), which sets
 * their password and marks their address verified. The route emails the accept
 * link to the invitee; the token is also returned once so the inviter can hand
 * it over directly when mail is not configured.
 */
const INVITE_TTL_DAYS = 14;

export async function inviteMember(
  prisma: PrismaClient,
  params: { organizationId: string; actorUserId: string; email: string; role: Role; fullName?: string },
) {
  const { organizationId, actorUserId, email, role } = params;

  return prisma.$transaction(async (tx) => {
    const existingUser = await tx.user.findUnique({ where: { email } });
    const user =
      existingUser ??
      (await tx.user.create({
        data: {
          email,
          fullName: params.fullName ?? email.split('@')[0] ?? email,
          passwordHash: await hashPassword(crypto.randomUUID() + crypto.randomUUID()),
        },
      }));

    const existingMembership = await tx.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });
    if (existingMembership) throw conflict('This person is already a member of the organization');

    const { token, hash } = generateInviteToken();
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);

    const membership = await tx.membership.create({
      data: {
        organizationId,
        userId: user.id,
        role,
        status: 'invited',
        invitedById: actorUserId,
        invitedAt: new Date(),
        inviteTokenHash: hash,
        inviteExpiresAt: expiresAt,
      },
    });

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: 'create',
      entityType: 'Membership',
      entityId: membership.id,
      after: { email, role, status: membership.status },
    });

    return { membership, invite: { token, expiresAt, email } };
  });
}

/**
 * Re-issue the invite token for a membership that is still `invited` (e.g. the
 * first token expired or was lost). Active memberships have nothing to redeem.
 */
export async function resendInvite(
  prisma: PrismaClient,
  params: { organizationId: string; actorUserId: string; membershipId: string },
) {
  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({
      where: { id: params.membershipId, organizationId: params.organizationId },
      include: { user: true },
    });
    if (!membership) throw notFound('Membership not found in this organization');
    if (membership.status !== 'invited') {
      throw conflict('This membership is already active; no invitation is pending');
    }

    const { token, hash } = generateInviteToken();
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
    await tx.membership.update({
      where: { id: membership.id },
      data: { inviteTokenHash: hash, inviteExpiresAt: expiresAt, invitedAt: new Date() },
    });

    await recordAudit(tx, {
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      action: 'update',
      entityType: 'Membership',
      entityId: membership.id,
      after: { inviteResent: true, inviteExpiresAt: expiresAt.toISOString() },
    });

    return { invite: { token, expiresAt, email: membership.user.email, role: membership.role as Role } };
  });
}

export async function updateMembership(
  prisma: PrismaClient,
  params: {
    organizationId: string;
    actorUserId: string;
    membershipId: string;
    patch: { role?: Role; status?: 'active' | 'disabled' };
  },
) {
  const { organizationId, actorUserId, membershipId, patch } = params;

  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({ where: { id: membershipId, organizationId } });
    if (!membership) throw notFound('Membership not found in this organization');

    const owners = await tx.membership.count({
      where: { organizationId, role: 'owner_admin', status: 'active' },
    });
    const demotingLastOwner =
      membership.role === 'owner_admin' &&
      owners <= 1 &&
      ((patch.role !== undefined && patch.role !== 'owner_admin') || patch.status === 'disabled');
    if (demotingLastOwner) {
      throw conflict('An organization must always keep at least one active owner/admin');
    }

    const updated = await tx.membership.update({
      where: { id: membership.id },
      data: {
        ...(patch.role ? { role: patch.role } : {}),
        ...(patch.status ? { status: patch.status } : {}),
      },
    });

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: 'update',
      entityType: 'Membership',
      entityId: membership.id,
      before: { role: membership.role, status: membership.status },
      after: { role: updated.role, status: updated.status },
    });

    return updated;
  });
}
