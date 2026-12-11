import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";
import { login, logout } from "../firebase/auth";
import { upiApiBaseUrl, upiApiRequest } from "../firebase/upiApi";
import {
  calculateAge,
  findAgeGroup,
  getRequiredAsanaCount,
  REQUIRED_ASANAS_BY_EXPERIENCE,
} from "../utils/examination";

const currentYear = new Date().getFullYear();
const examinationYears = Array.from({ length: 4 }, (_, index) => currentYear + index);
const TEST_FORM_DATA = {
  name: "Aarav Kumar",
  registrationNumber: `EX-${currentYear}-TEST`,
  dateOfBirth: "2016-05-10",
  gender: "Male",
  class: "5th Standard",
  email: "aarav.kumar@test.com",
  phone: "9876543210",
  institution: "Green Valley School",
  instructor: "Ravi Sharma",
  examinationYear: String(currentYear),
  yogaExperienceYears: "2",
  scores: Array(8).fill("8"),
};

const ExaminationRegistration = ({ user, authLoading }) => {
  const [ageGroups, setAgeGroups] = useState([]);
  const [ageGroupsLoading, setAgeGroupsLoading] = useState(true);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [verifiedRole, setVerifiedRole] = useState("");
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    name: "",
    registrationNumber: "",
    dateOfBirth: "",
    gender: "",
    class: "",
    email: "",
    phone: "",
    institution: "",
    instructor: "",
    examinationYear: String(currentYear),
    yogaExperienceYears: "",
    scores: [],
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const requestTimeout = window.setTimeout(() => controller.abort(), 15000);
    upiApiRequest("/api/examination/age-groups", { signal: controller.signal })
      .then((response) => {
        if (active) setAgeGroups(response.ageGroups || []);
      })
      .catch((loadError) => {
        console.error("Could not load examination age groups:", loadError);
        if (active) {
          const reason = loadError.name === "AbortError"
            ? `The API did not respond within 15 seconds at ${upiApiBaseUrl}.`
            : loadError.message;
          setError(
            `Could not load age-group marking rules: ${reason} ` +
            `Check ${upiApiBaseUrl}/health. It should return {"status":"ok"}.`
          );
        }
      })
      .finally(() => {
        window.clearTimeout(requestTimeout);
        if (active) setAgeGroupsLoading(false);
      });
    return () => {
      active = false;
      window.clearTimeout(requestTimeout);
      controller.abort();
    };
  }, []);

  const age = useMemo(() => calculateAge(form.dateOfBirth), [form.dateOfBirth]);
  const ageGroup = useMemo(() => findAgeGroup(age, ageGroups), [age, ageGroups]);
  const asanaCount = getRequiredAsanaCount(form.yogaExperienceYears);
  const marksPerAsana = Math.max(1, Number(ageGroup?.marksPerAsana) || 10);
  const maxMarks = asanaCount * marksPerAsana;
  const role = user?.role || verifiedRole;
  const isStaff = ["committee", "admin"].includes(role);

  useEffect(() => {
    if (user?.role) setVerifiedRole(user.role);
    else if (!auth.currentUser) setVerifiedRole("");
  }, [user]);

  const handleLogin = async (event) => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const credential = await login(loginForm.email.trim(), loginForm.password);
      if (!credential?.user) throw new Error("Firebase did not return a signed-in user.");

      const profile = await getDoc(doc(db, "users", credential.user.uid));
      const signedInRole = profile.exists() ? profile.data().role : null;
      if (!["committee", "admin"].includes(signedInRole)) {
        await logout();
        throw new Error("This account is not authorized. Ask an administrator to assign the committee or admin role.");
      }
      setVerifiedRole(signedInRole);
    } catch (loginError) {
      console.error("Examination staff login failed:", loginError);
      setLoginError(loginError.message || "Could not sign in.");
    } finally {
      setLoggingIn(false);
    }
  };

  useEffect(() => {
    setForm((current) => {
      if (current.scores.length === asanaCount) return current;
      return {
        ...current,
        scores: Array.from(
          { length: asanaCount },
          (_, index) => current.scores[index] || ""
        ),
      };
    });
  }, [asanaCount]);

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const fillTestData = () => {
    setForm(TEST_FORM_DATA);
    setStep(1);
    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (step === 1) {
      setStep(2);
      return;
    }

    setSubmitting(true);
    const controller = new AbortController();
    const requestTimeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Sign in with a committee or admin account to submit marks.");
      const accessToken = await currentUser.getIdToken();
      const response = await upiApiRequest("/api/examination-registrations", {
        method: "POST",
        accessToken,
        signal: controller.signal,
        body: JSON.stringify({
          ...form,
          examinationYear: Number(form.examinationYear),
          yogaExperienceYears: Number(form.yogaExperienceYears),
          age,
        }),
      });
      setConfirmation(response);
    } catch (submitError) {
      console.error("Examination marks submission failed:", submitError);
      setError(submitError.name === "AbortError"
        ? "The save request timed out. Check the backend and Firestore connection before retrying; the record may still have been saved."
        : submitError.message || "Could not submit examination marks.");
    } finally {
      window.clearTimeout(requestTimeout);
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <main className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4 md:p-8">
        <section className="mx-auto mt-8 max-w-2xl rounded-3xl bg-white p-8 text-center shadow-xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-3xl text-green-700">✓</div>
          <h1 className="mt-4 text-3xl font-bold text-purple-700">Examination marks submitted</h1>
          <p className="mt-2 text-gray-600">The student details and marks have been saved to the examination record.</p>
          <p className="mt-5 rounded-xl bg-purple-50 p-4 font-mono text-2xl font-bold text-purple-800">
            {confirmation.serialNumber}
          </p>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-purple-600">Examination record serial number</p>
          <p className="mt-4 font-mono text-sm text-gray-600">
            Examination registration number: {confirmation.registrationNumber}
          </p>
          <p className="mt-3 text-sm text-gray-600">
            {confirmation.examinationYear} · {confirmation.ageGroupName} · {confirmation.totalMarks} / {confirmation.maximumMarks} marks
          </p>
          <Link to="/" className="mt-6 inline-flex rounded-xl bg-purple-700 px-5 py-3 font-semibold text-white">
            Return home
          </Link>
        </section>
      </main>
    );
  }

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4">
        <p role="status" className="rounded-2xl bg-white p-6 text-gray-600 shadow-lg">Checking staff access...</p>
      </main>
    );
  }

  if (!isStaff) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4">
        <section className="w-full max-w-md rounded-3xl bg-white p-8 shadow-xl">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-purple-100 text-3xl">🧘</div>
            <h1 className="mt-4 text-3xl font-bold text-purple-700">Examination Staff Login</h1>
            <p className="mt-2 text-sm text-gray-600">Sign in with a committee or admin account to enter examination marks.</p>
          </div>
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <label className="block text-sm font-medium text-gray-700">
              Email
              <input
                type="email"
                autoComplete="username"
                value={loginForm.email}
                onChange={(event) => setLoginForm((current) => ({ ...current, email: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3"
                required
              />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={loginForm.password}
                onChange={(event) => setLoginForm((current) => ({ ...current, password: event.target.value }))}
                className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3"
                required
              />
            </label>
            {loginError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loginError}</p>}
            <button type="submit" disabled={loggingIn} className="w-full rounded-xl bg-gradient-to-r from-purple-600 to-orange-500 px-4 py-3 font-semibold text-white disabled:opacity-60">
              {loggingIn ? "Signing in..." : "Sign in"}
            </button>
          </form>
          <Link to="/" className="mt-4 block text-center text-sm font-medium text-purple-700 hover:underline">Return home</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4 md:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="rounded-3xl bg-white p-6 shadow-lg md:p-8">
          <p className="text-sm font-bold uppercase tracking-wider text-orange-600">Student examination entry</p>
          <h1 className="mt-2 text-3xl font-extrabold text-purple-800">Yoga Examination Marks</h1>
          <p className="mt-2 text-gray-600">Enter the student details, then record marks for the selected examination.</p>
          <div className="mt-5 flex items-center gap-3 text-sm font-semibold">
            <span className={`rounded-full px-3 py-1 ${step === 1 ? "bg-purple-700 text-white" : "bg-purple-100 text-purple-700"}`}>1. Student details</span>
            <span className={`rounded-full px-3 py-1 ${step === 2 ? "bg-purple-700 text-white" : "bg-gray-100 text-gray-600"}`}>2. Experience & marks</span>
          </div>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        {process.env.NODE_ENV === "development" && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={fillTestData}
              className="rounded-lg bg-purple-100 px-3 py-1.5 text-xs font-medium text-purple-700 transition-colors hover:bg-purple-200"
            >
              Load Test Data
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="rounded-3xl bg-white p-6 shadow-lg md:p-8">
          {step === 1 ? (
            <section className="space-y-5">
              <h2 className="text-xl font-bold text-gray-800">Student and institution details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-gray-700">
                  Student name *
                  <input required maxLength={120} value={form.name} onChange={(event) => updateForm("name", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Registration number *
                  <input required minLength={3} maxLength={40} value={form.registrationNumber} onChange={(event) => updateForm("registrationNumber", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3 uppercase" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Date of birth *
                  <input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth} onChange={(event) => updateForm("dateOfBirth", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Gender
                  <select value={form.gender} onChange={(event) => updateForm("gender", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-4 py-3">
                    <option value="">Prefer not to say</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  School / institution *
                  <input required maxLength={160} value={form.institution} onChange={(event) => updateForm("institution", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Instructor name *
                  <input required maxLength={120} value={form.instructor} onChange={(event) => updateForm("instructor", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Class / grade
                  <input maxLength={50} value={form.class} onChange={(event) => updateForm("class", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Contact phone
                  <input type="tel" maxLength={15} value={form.phone} onChange={(event) => updateForm("phone", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
                <label className="text-sm font-semibold text-gray-700 sm:col-span-2">
                  Contact email
                  <input type="email" maxLength={254} value={form.email} onChange={(event) => updateForm("email", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3" />
                </label>
              </div>
              {age !== null && (
                <div className="rounded-2xl border border-purple-100 bg-purple-50 p-4">
                  <p className="font-bold text-purple-800">Age: {age}</p>
                  <p className="mt-1 text-sm text-purple-700">
                    Age group: {ageGroupsLoading ? "Loading age groups..." : ageGroup?.name || "General"}
                  </p>
                  <p className="mt-1 text-sm text-gray-600">
                    The examination marking section adjusts to the age group selected for this student.
                  </p>
                </div>
              )}
              <button type="submit" className="rounded-xl bg-gradient-to-r from-purple-600 to-orange-500 px-6 py-3 font-bold text-white">
                Continue to mark entry
              </button>
            </section>
          ) : (
            <section className="space-y-5">
              <h2 className="text-xl font-bold text-gray-800">Examination year, experience & marks</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-gray-700">
                  Examination year *
                  <select required value={form.examinationYear} onChange={(event) => updateForm("examinationYear", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-4 py-3">
                    {examinationYears.map((year) => <option value={year} key={year}>{year}</option>)}
                  </select>
                </label>
                <label className="text-sm font-semibold text-gray-700">
                  Years of yoga experience *
                  <select required value={form.yogaExperienceYears} onChange={(event) => updateForm("yogaExperienceYears", event.target.value)} className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-4 py-3">
                    <option value="">Select years of experience</option>
                    {Object.entries(REQUIRED_ASANAS_BY_EXPERIENCE).map(([years, count]) => (
                      <option key={years} value={years}>
                        {years} {Number(years) === 1 ? "year" : "years"} - {count} asanas
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
                <h3 className="font-bold text-orange-800">Enter examination marks</h3>
                <p className="mt-1 text-sm text-gray-700">
                  {asanaCount
                    ? `${form.yogaExperienceYears} years of experience requires marks for ${asanaCount} asanas.`
                    : "Select years of experience to see how many marks to enter."}
                </p>
                <p className="mt-1 text-sm text-gray-700">
                  Age group: {ageGroup?.name || "General"} · {marksPerAsana} marks per asana
                  {asanaCount > 0 ? ` · ${maxMarks} maximum marks` : ""}
                </p>
                {ageGroupsLoading && (
                  <p role="status" className="mt-1 text-xs text-gray-600">Loading age-group marking rules. You can still submit; the server will validate the marks.</p>
                )}
                {age !== null && <p className="mt-1 text-xs text-gray-600">Student age: {age}</p>}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {form.scores.map((score, index) => (
                  <label key={index} className="text-sm font-semibold text-gray-700">
                    Asana {index + 1} marks (0–{marksPerAsana}) *
                    <input
                      required
                      type="number"
                      min="0"
                      max={marksPerAsana}
                      step="0.5"
                      value={score}
                      onChange={(event) => setForm((current) => ({
                        ...current,
                        scores: current.scores.map((value, scoreIndex) =>
                          scoreIndex === index ? event.target.value : value
                        ),
                      }))}
                      className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3"
                    />
                  </label>
                ))}
              </div>
              {asanaCount > 0 && (
                <p className="text-sm font-semibold text-purple-700">
                  Entered total: {form.scores.reduce((total, score) => total + (Number(score) || 0), 0)} / {maxMarks}
                </p>
              )}
              {!asanaCount && (
                <p className="rounded-xl bg-gray-50 p-4 text-sm text-gray-600">
                  Choose years of yoga experience above to display the required mark fields.
                </p>
              )}

              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => setStep(1)} className="rounded-xl border border-gray-300 px-6 py-3 font-semibold text-gray-700">
                  Back
                </button>
                <button type="submit" disabled={submitting || !asanaCount} className="rounded-xl bg-gradient-to-r from-purple-600 to-orange-500 px-6 py-3 font-bold text-white disabled:opacity-50">
                  {submitting ? "Submitting..." : "Submit marks"}
                </button>
              </div>
            </section>
          )}
        </form>
      </div>
    </main>
  );
};

export default ExaminationRegistration;
