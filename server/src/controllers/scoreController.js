const scoreService = require('../services/scoreService');

const getScores = async (req, res, next) => {
  try {
    const { eventId, teamId } = req.params;
    const result = await scoreService.getScores(eventId, teamId, req.user.id);
    res.json({ data: result, error: null });
  } catch (err) {
    next(err);
  }
};

const putScores = async (req, res, next) => {
  try {
    const { eventId, teamId } = req.params;
    const { scores, comment } = req.body;
    const result = await scoreService.upsertScores(eventId, teamId, req.user.id, scores, comment);
    res.json({ data: result, error: null });
  } catch (err) {
    next(err);
  }
};

const getScoresSummary = async (req, res, next) => {
  try {
    const { eventId } = req.params;
    const summary = await scoreService.getScoresSummary(eventId, req.user.id);
    res.json({ data: summary, error: null });
  } catch (err) {
    next(err);
  }
};

const getScoringsSummaryAdmin = async (req, res, next) => {
  try {
    const { eventId } = req.params;
    const summary = await scoreService.getScoringsSummaryAdmin(eventId);
    res.json({ data: summary, error: null });
  } catch (err) {
    next(err);
  }
};

// Success is a CSV file, not the { data, error } envelope; errors still go
// through next(err) and get the JSON envelope from errorHandler.
const exportScoresCsv = async (req, res, next) => {
  try {
    const { eventId } = req.params;
    const { filename, csv } = await scoreService.getScoresCsv(eventId);
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      // Every judge's scores and comments: keep it out of browser and proxy caches.
      'Cache-Control': 'no-store',
    });
    res.send(csv);
  } catch (err) {
    next(err);
  }
};

module.exports = { getScores, putScores, getScoresSummary, getScoringsSummaryAdmin, exportScoresCsv };
