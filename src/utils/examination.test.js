import {
  calculateAge,
  findAgeGroup,
  getRequiredAsanaCount,
  REQUIRED_ASANAS_BY_EXPERIENCE,
} from "./examination";

describe("examination age helpers", () => {
  test("calculates age relative to a date and handles birthdays", () => {
    expect(calculateAge("2010-12-06", new Date("2026-12-05T12:00:00Z"))).toBe(15);
    expect(calculateAge("2010-12-05", new Date("2026-12-05T12:00:00Z"))).toBe(16);
    expect(calculateAge("", new Date("2026-12-05T12:00:00Z"))).toBeNull();
  });

  test("finds the configured age group for the calculated age", () => {
    const groups = [{ id: "junior", name: "Junior", min: 8, max: 12 }];
    expect(findAgeGroup(10, groups)).toEqual(groups[0]);
    expect(findAgeGroup(13, groups)).toBeNull();
  });

  test("maps each selected yoga experience year to its required asana count", () => {
    expect(Object.entries(REQUIRED_ASANAS_BY_EXPERIENCE).map(([years, count]) => (
      [Number(years), getRequiredAsanaCount(years), count]
    ))).toEqual([
      [1, 5, 5],
      [2, 8, 8],
      [3, 10, 10],
      [4, 12, 12],
      [5, 15, 15],
      [6, 17, 17],
      [7, 20, 20],
      [8, 22, 22],
      [9, 25, 25],
      [10, 30, 30],
    ]);
    expect(getRequiredAsanaCount("")).toBe(0);
    expect(getRequiredAsanaCount(11)).toBe(0);
  });
});
