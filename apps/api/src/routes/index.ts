/**
 * API surface, mounted under `/api/v1`.
 *
 * The version prefix exists from day one because a mobile app will consume this
 * same API and must not be broken by web-only changes.
 */

import { onboardingRouter } from './onboarding.js';
import { Router } from 'express';

import { hierarchyRouter } from './hierarchy.js';
import { bulkUnitsRouter } from './bulk-units.js';
import { importsRouter } from './imports.js';
import { authRouter } from './auth.js';
import { auditRouter } from './audit.js';
import { exportsRouter } from './exports.js';
import { healthRouter } from './health.js';
import { moneyRouter } from './money.js';
import { noticesRouter } from './notices.js';
import { operationsRouter } from './operations.js';
import { organizationsRouter } from './organizations.js';
import { platformRouter } from './platform.js';
import { portalRouter } from './portal.js';
import { portfolioRouter } from './portfolio.js';
import { publicRouter } from './public.js';
import { reportsRouter } from './reports.js';
import { translationsRouter } from './translations.js';
import { webhooksRouter } from './webhooks.js';
import { apiRateLimiter } from '../middleware/rate-limit.js';

export const apiRouter = Router();

// Health stays outside the limiter: uptime probes must answer even while the
// limiter is shedding an abusive client.
apiRouter.use('/health', healthRouter);

// Global per-IP budget for everything below (auth has its own stricter one).
apiRouter.use(apiRateLimiter());

apiRouter.use('/auth', authRouter);
apiRouter.use('/', publicRouter);
apiRouter.use('/', webhooksRouter);
apiRouter.use('/', onboardingRouter);
apiRouter.use('/', portalRouter);
apiRouter.use('/organizations', organizationsRouter);
apiRouter.use('/', platformRouter);
apiRouter.use('/translations', translationsRouter);
apiRouter.use('/', auditRouter);
apiRouter.use('/', exportsRouter);
apiRouter.use('/', hierarchyRouter);
apiRouter.use('/', bulkUnitsRouter);
apiRouter.use('/', importsRouter);
apiRouter.use('/', portfolioRouter);
apiRouter.use('/', moneyRouter);
apiRouter.use('/', noticesRouter);
apiRouter.use('/', operationsRouter);
apiRouter.use('/', reportsRouter);
