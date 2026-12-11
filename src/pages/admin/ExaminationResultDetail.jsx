import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../../firebase/firebaseConfig";
import {
  getEvaluationStatus,
  getExaminationScoreValues,
  getExaminationTotal,
  getExaminationYear,
  getYogaExperience,
} from "./examinationResultsUtils";

const formatValue = (value) => {
  if (value === undefined || value === null || value === "") return "Not recorded";
  if (typeof value === "object" && typeof value.toDate === "function") return value.toDate().toLocaleString();
  if (Array.isArray(value)) return value.join(", ") || "Not recorded";
  return String(value);
};

const ExaminationResultDetail = () => {
  const { registrationId } = useParams();
  const [registration, setRegistration] = useState(null);
  const [score, setScore] = useState({});
  const [scoreInputs, setScoreInputs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [savingScores, setSavingScores] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const loadResult = async () => {
      setLoading(true);
      setError("");
      try {
        const [registrationSnapshot, scoreSnapshot] = await Promise.all([
          getDoc(doc(db, "examinationRegistrations", registrationId)),
          getDoc(doc(db, "examinationScores", registrationId)),
        ]);
        if (!active) return;
        if (!registrationSnapshot.exists()) {
          setError("The requested examination registration was not found.");
          setRegistration(null);
          setScore({});
          return;
        }
        const record = { id: registrationSnapshot.id, ...registrationSnapshot.data() };
        const savedScore = scoreSnapshot.exists() ? scoreSnapshot.data() : {};
        const count = Math.max(1, Math.min(30, Number(record.asanaCount) || record.selectedAsanas?.length || 5));
        const values = getExaminationScoreValues(savedScore, record);
        setRegistration(record);
        setScore(savedScore);
        setScoreInputs(Array.from({ length: count }, (_, index) => (
          values[index] === null ? "" : String(values[index])
        )));
      } catch (loadError) {
        console.error("Could not load individual examination result:", loadError);
        if (active) setError("Could not load this examination result. Confirm administrator access and Firestore rules.");
      } finally {
        if (active) setLoading(false);
      }
    };
    loadResult();
    return () => { active = false; };
  }, [registrationId]);

  const total = getExaminationTotal(score, registration || {});
  const evaluationStatus = getEvaluationStatus(registration || {}, score);
  const asanas = Array.isArray(registration?.selectedAsanas) ? registration.selectedAsanas : [];
  const marksPerAsana = Math.max(1, Number(registration?.marksPerAsana) || 10);
  const maximumMarks = Number(registration?.maximumMarks) || marksPerAsana * scoreInputs.length;
  const isDeclared = score.resultDeclared === true || registration?.resultDeclared === true;
  const finalResult = isDeclared
    ? score.finalResult || registration?.finalResult || "Declared"
    : "Not officially declared";

  const markAttendance = async (attendanceStatus) => {
    if (!registration) return;
    setSavingAttendance(true);
    setError("");
    setMessage("");
    try {
      await updateDoc(doc(db, "examinationRegistrations", registration.id), {
        attendanceStatus,
        attendedAt: attendanceStatus === "attended" ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      setRegistration((current) => ({ ...current, attendanceStatus }));
      setMessage(`Attendance updated: ${attendanceStatus === "attended" ? "attended" : "not attended"}.`);
    } catch (saveError) {
      console.error("Could not update examination attendance:", saveError);
      setError("Could not update attendance. Check Firestore access and try again.");
    } finally {
      setSavingAttendance(false);
    }
  };

  const saveScores = async (event) => {
    event.preventDefault();
    if (!registration || registration.attendanceStatus !== "attended") {
      setError("Mark the student as attended before entering examination marks.");
      return;
    }

    const numericScores = scoreInputs.map(Number);
    if (scoreInputs.length !== registration.asanaCount ||
      scoreInputs.some((value, index) => value === "" || !Number.isFinite(numericScores[index]) ||
        numericScores[index] < 0 || numericScores[index] > marksPerAsana)) {
      setError(`Enter a mark from 0 to ${marksPerAsana} for each selected asana.`);
      return;
    }

    setSavingScores(true);
    setError("");
    setMessage("");
    try {
      const nextTotal = numericScores.reduce((sum, mark) => sum + mark, 0);
      const scoreData = {
        registrationId: registration.id,
        registrationNumber: registration.registrationNumber,
        studentName: registration.name,
        examinationYear: registration.examinationYear,
        ageGroupName: registration.ageGroupName || "General",
        selectedAsanas: asanas,
        scores: numericScores,
        total: nextTotal,
        maximumMarks,
        evaluationStatus: "evaluated",
        resultDeclared: isDeclared,
        ...(score.finalResult ? { finalResult: score.finalResult } : {}),
        updatedAt: serverTimestamp(),
      };
      const batch = writeBatch(db);
      batch.set(doc(db, "examinationScores", registration.id), scoreData);
      batch.update(doc(db, "examinationRegistrations", registration.id), {
        evaluationStatus: "evaluated",
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setScore(scoreData);
      setRegistration((current) => ({ ...current, evaluationStatus: "evaluated" }));
      setMessage(`Marks saved: ${nextTotal} / ${maximumMarks}.`);
    } catch (saveError) {
      console.error("Could not save examination marks:", saveError);
      setError("Could not save examination marks. Check Firestore access and try again.");
    } finally {
      setSavingScores(false);
    }
  };

  const studentFields = registration ? [
    ["Certificate serial number", registration.serialNumber],
    ["Student name", registration.name],
    ["Registration number", registration.registrationNumber],
    ["Registration year", registration.registrationYear],
    ["Examination year", getExaminationYear(registration)],
    ["Date of birth", registration.dateOfBirth],
    ["Age", registration.age],
    ["Age group", registration.ageGroupName],
    ["Gender", registration.gender],
    ["Class", registration.class],
    ["Institution", registration.institution],
    ["Instructor", registration.instructor],
    ["Yoga experience", getYogaExperience(registration)],
    ["Email", registration.email],
    ["Phone", registration.phone],
    ["Attendance status", registration.attendanceStatus],
    ["Evaluation status", evaluationStatus.replace("-", " ")],
  ] : [];

  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-3xl font-bold text-purple-700">Individual Examination Record</h1>
            <p className="mt-1 text-gray-600">Independent examination registration, attendance, and age-based marks.</p>
          </div>
          <Link to="/admin/examination-results" className="w-fit rounded-lg border border-purple-200 bg-white px-4 py-2 text-sm font-semibold text-purple-700">
            Back to Examination Records
          </Link>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-700">{message}</p>}
        {loading ? (
          <div className="rounded-2xl bg-white p-6 text-gray-600 shadow">Loading student examination details...</div>
        ) : registration && (
          <>
            <section className="rounded-2xl bg-white p-5 shadow-lg">
              <h2 className="mb-4 text-xl font-bold text-gray-800">Student information</h2>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {studentFields.map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-gray-50 p-3">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</dt>
                    <dd className="mt-1 break-words font-medium capitalize text-gray-900">{formatValue(value)}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-800">Examination attendance</h2>
                  <p className="mt-1 text-sm text-gray-600">A registration is not treated as proof of attendance.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={savingAttendance || registration.attendanceStatus === "attended"} onClick={() => markAttendance("attended")} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    Mark attended
                  </button>
                  <button type="button" disabled={savingAttendance || registration.attendanceStatus === "absent"} onClick={() => markAttendance("absent")} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-50">
                    Mark not attended
                  </button>
                </div>
              </div>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-lg">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-800">Age-based examination marking</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    {registration.ageGroupName || "General"} · {scoreInputs.length} selected asana(s) · up to {marksPerAsana} marks each
                  </p>
                </div>
                <p className="text-lg font-bold text-purple-700">
                  Total: {total === null ? "—" : total} / {maximumMarks}
                </p>
              </div>
              <form onSubmit={saveScores} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  {scoreInputs.map((value, index) => (
                    <label key={index} className="text-sm font-semibold text-gray-700">
                      {asanas[index] || `Asana ${index + 1}`} · max {marksPerAsana}
                      <input
                        type="number"
                        min="0"
                        max={marksPerAsana}
                        step="0.5"
                        value={value}
                        onChange={(event) => setScoreInputs((current) => current.map((mark, markIndex) =>
                          markIndex === index ? event.target.value : mark
                        ))}
                        disabled={registration.attendanceStatus !== "attended"}
                        className="mt-1 w-full rounded-xl border border-gray-300 px-4 py-3 disabled:bg-gray-100"
                      />
                    </label>
                  ))}
                </div>
                <button type="submit" disabled={savingScores || registration.attendanceStatus !== "attended"} className="rounded-xl bg-gradient-to-r from-purple-600 to-orange-500 px-5 py-3 font-semibold text-white disabled:opacity-50">
                  {savingScores ? "Saving marks..." : "Save examination marks"}
                </button>
                {registration.attendanceStatus !== "attended" && (
                  <p className="text-sm text-amber-700">Mark the student as attended before entering marks.</p>
                )}
              </form>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-purple-50 p-4">
                  <p className="text-xs font-semibold uppercase text-purple-600">Examination status</p>
                  <p className="mt-1 font-bold capitalize text-gray-900">{registration.attendanceStatus}</p>
                </div>
                <div className="rounded-xl bg-orange-50 p-4">
                  <p className="text-xs font-semibold uppercase text-orange-700">Final result</p>
                  <p className="mt-1 font-bold text-gray-900">{finalResult}</p>
                </div>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
};

export default ExaminationResultDetail;
