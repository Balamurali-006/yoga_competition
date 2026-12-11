export const getExaminationYear = (participant = {}) => {
  const explicitYear = Number(participant.examinationYear);
  if (Number.isInteger(explicitYear) && explicitYear > 1900) return explicitYear;

  const visitedAt = participant.visitedAt;
  if (!visitedAt) return null;
  const date = visitedAt && typeof visitedAt.toDate === "function"
    ? visitedAt.toDate()
    : new Date(visitedAt);
  return Number.isNaN(date.getTime()) ? null : date.getFullYear();
};

export const getYogaExperience = (participant = {}) => (
  participant.yogaExperience || participant.yearsOfExperience || participant.experience || ""
);

export const getExaminationScoreValues = (score = {}, participant = {}) => {
  const scoreArray = Array.isArray(score.scores)
    ? score.scores
    : Array.isArray(participant.scores)
      ? participant.scores
      : null;
  const scoreCount = Math.max(1, Math.min(
    30,
    Number(participant.asanaCount) || participant.selectedAsanas?.length || 5
  ));

  return Array.from({ length: scoreCount }, (_, index) => {
    const value = scoreArray
      ? scoreArray[index]
      : score[`asana${index + 1}`] ?? participant[`asana${index + 1}`];
    return value !== undefined && value !== null && value !== "" && Number.isFinite(Number(value))
      ? Number(value)
      : null;
  });
};

export const getEvaluationStatus = (participant = {}, score = {}) => {
  const explicitStatus = String(participant.evaluationStatus || "").toLowerCase();
  if (["evaluated", "in-progress", "pending"].includes(explicitStatus)) return explicitStatus;

  const scoreValues = getExaminationScoreValues(score, participant);
  const scoredCount = scoreValues.filter((value) => value !== null).length;
  if (scoredCount === scoreValues.length || (score.total !== undefined && score.total !== null)) return "evaluated";
  if (scoredCount > 0) return "in-progress";
  return "pending";
};

export const getExaminationTotal = (score = {}, participant = {}) => {
  const scoreValues = getExaminationScoreValues(score, participant);
  if (score.total !== undefined && score.total !== null && Number.isFinite(Number(score.total))) {
    return Number(score.total);
  }
  if (participant.score !== undefined && participant.score !== null && Number.isFinite(Number(participant.score))) {
    return Number(participant.score);
  }
  if (scoreValues.some((value) => value === null)) return null;
  return scoreValues.reduce((total, value) => total + value, 0);
};

export const normalizeSearchValue = (value) => String(value || "").trim().toLowerCase();
