import {
  getEvaluationStatus,
  getExaminationScoreValues,
  getExaminationTotal,
  getExaminationYear,
  getYogaExperience,
  normalizeSearchValue,
} from "./examinationResultsUtils";

describe("examination result helpers", () => {
  test("uses the examination year or the year attendance was recorded", () => {
    expect(getExaminationYear({ examinationYear: 2025 })).toBe(2025);
    expect(getExaminationYear({ visitedAt: "2024-11-12T10:00:00.000Z" })).toBe(2024);
    expect(getExaminationYear({ visitedAt: null })).toBeNull();
  });

  test("supports legacy yoga-experience field names", () => {
    expect(getYogaExperience({ yogaExperience: "3 years" })).toBe("3 years");
    expect(getYogaExperience({ yearsOfExperience: "2 years" })).toBe("2 years");
  });

  test("derives evaluation progress and totals from saved marks", () => {
    const participant = { scores: [8, 9, 7, 10, 6] };
    expect(getEvaluationStatus(participant)).toBe("evaluated");
    expect(getExaminationScoreValues({}, participant)).toEqual([8, 9, 7, 10, 6]);
    expect(getExaminationTotal({}, participant)).toBe(40);
    expect(getEvaluationStatus({ scores: [8, null] })).toBe("in-progress");
    expect(getEvaluationStatus({})).toBe("pending");
  });

  test("supports the configured number of experience-based asana marks", () => {
    const registration = { asanaCount: 30, selectedAsanas: Array(30).fill("Pose") };
    const score = { scores: Array(30).fill(1) };
    expect(getExaminationScoreValues(score, registration)).toEqual(Array(30).fill(1));
    expect(getExaminationTotal(score, registration)).toBe(30);
    expect(getEvaluationStatus(registration, score)).toBe("evaluated");
  });

  test("normalizes search values", () => {
    expect(normalizeSearchValue("  Student-001 ")).toBe("student-001");
  });
});
