const { Router } = require('express');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { exportScoresValidators } = require('../validators/scoreValidators');
const scoreController = require('../controllers/scoreController');

const router = Router({ mergeParams: true });

router.use(auth);

router.get('/scoring-summary', requireRole('admin'), scoreController.getScoringsSummaryAdmin);
router.get(
  '/scoring-summary/export',
  requireRole('admin'),
  exportScoresValidators,
  validate,
  scoreController.exportScoresCsv
);

module.exports = router;
