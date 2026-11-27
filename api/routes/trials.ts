const express = require('express');
const { authMiddleware } = require('../middleware/auth');
const { ok, fail } = require('../utils/response');
const {
  getUserTrialEligibility,
  activateCampaignTrial,
} = require('../utils/trial');

const router = express.Router();

// GET /api/trials/status — Authenticated user's role-specific trial status & campaign eligibility
router.get('/status', authMiddleware, async (req: any, res: any) => {
  try {
    const eligibility = await getUserTrialEligibility(req.user.id);
    if (!eligibility) {
      return fail(res, 404, 'User not found');
    }
    return ok(res, eligibility);
  } catch (error: any) {
    return fail(res, 500, 'Failed to check free access eligibility');
  }
});

// POST /api/trials/activate — Confirm and activate eligible existing-user free trial (idempotent, backend-validated)
router.post('/activate', authMiddleware, async (req: any, res: any) => {
  try {
    const result = await activateCampaignTrial(req.user.id);
    if (!result.success) {
      return fail(res, result.statusCode || 400, result.error || 'Unable to activate free access');
    }
    return ok(res, result.data, 'Your free access is now active');
  } catch (error: any) {
    return fail(res, 500, 'Failed to activate free access');
  }
});

module.exports = router;
