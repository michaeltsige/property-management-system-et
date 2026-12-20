/**
 * Public workspace directory.
 *
 * The one unauthenticated surface besides auth: a workspace host
 * (`slug.ROOT_DOMAIN`) needs the organization's name to render its sign-in
 * door. Only active, non-deleted organizations answer, and the response carries
 * nothing but the name and the slug the visitor already typed — no member
 * names, no contact details, no state beyond "this workspace exists".
 */

import { Router } from 'express';
import { z } from 'zod';

import { slugSchema } from '@pms/shared';

import { createRateLimiter } from '../middleware/rate-limit.js';
import { validate } from '../middleware/validate.js';
import { getPrisma } from '../lib/prisma.js';
import { notFound } from '../lib/errors.js';
import { str } from '../lib/query.js';

const limiter = createRateLimiter({
  windowMs: 60_000,
  max: 120,
  message: 'Too many requests. Please try again in a minute.',
});

export const publicRouter = Router();

publicRouter.get(
  '/public/workspaces/:slug',
  limiter,
  validate({ params: z.object({ slug: slugSchema }) }),
  async (req, res, next) => {
    try {
      const organization = await getPrisma().organization.findUnique({
        where: { slug: str(req.params.slug) },
        select: { name: true, slug: true, status: true, deletedAt: true },
      });
      // Unknown, suspended and closed workspaces are all the same 404: the
      // public directory never tells an outsider an organization's state.
      if (!organization || organization.deletedAt || organization.status !== 'active') {
        throw notFound('No workspace at this address');
      }
      res.json({ name: organization.name, slug: organization.slug });
    } catch (error) {
      next(error);
    }
  },
);
