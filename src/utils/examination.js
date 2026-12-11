export const REQUIRED_ASANAS_BY_EXPERIENCE = Object.freeze({
  1: 5,
  2: 8,
  3: 10,
  4: 12,
  5: 15,
  6: 17,
  7: 20,
  8: 22,
  9: 25,
  10: 30,
});

export const getRequiredAsanaCount = (yearsOfExperience) => (
  REQUIRED_ASANAS_BY_EXPERIENCE[Number(yearsOfExperience)] || 0
);

export const calculateAge = (dateOfBirth, referenceDate = new Date()) => {
  if (!dateOfBirth) return null;
  const birthDate = new Date(`${dateOfBirth}T00:00:00.000Z`);
  if (Number.isNaN(birthDate.getTime())) return null;
  let age = referenceDate.getUTCFullYear() - birthDate.getUTCFullYear();
  const birthdayHasPassed = referenceDate.getUTCMonth() > birthDate.getUTCMonth() ||
    (referenceDate.getUTCMonth() === birthDate.getUTCMonth() &&
      referenceDate.getUTCDate() >= birthDate.getUTCDate());
  if (!birthdayHasPassed) age -= 1;
  return age >= 0 ? age : null;
};

export const findAgeGroup = (age, groups) => (
  age === null
    ? null
    : groups.find((group) => age >= Number(group.min) && age <= Number(group.max)) || null
);
