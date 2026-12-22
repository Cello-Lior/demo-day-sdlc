import api from './api';

export const getScores = async (eventId, teamId) => {
  const response = await api.get(`/events/${eventId}/teams/${teamId}/scores`);
  return response.data.data;
};

export const putScores = async (eventId, teamId, payload) => {
  const response = await api.put(`/events/${eventId}/teams/${teamId}/scores`, payload);
  return response.data.data;
};

export const getScoresSummary = async (eventId) => {
  const response = await api.get(`/events/${eventId}/teams/scores-summary`);
  return response.data.data;
};

export const getScoringsSummary = async (eventId) => {
  const response = await api.get(`/events/${eventId}/scoring-summary`);
  return response.data.data;
};

const DEFAULT_SCORES_CSV_NAME = 'event-scores.csv';

const fileNameFromDisposition = (header) => {
  const match = /filename="?([^";]+)"?/i.exec(header || '');
  return match ? match[1] : DEFAULT_SCORES_CSV_NAME;
};

// Returns the CSV as a Blob plus the file name the server suggests.
export const downloadScoresCsv = async (eventId) => {
  const response = await api.get(`/events/${eventId}/scoring-summary/export`, {
    responseType: 'blob',
  });
  return {
    blob: response.data,
    filename: fileNameFromDisposition(response.headers['content-disposition']),
  };
};
