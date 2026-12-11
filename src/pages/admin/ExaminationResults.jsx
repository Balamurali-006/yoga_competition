import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  and,
  collection,
  documentId,
  getCountFromServer,
  getDocs,
  limit,
  or,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import { db } from "../../firebase/firebaseConfig";
import {
  getEvaluationStatus,
  getExaminationScoreValues,
  getExaminationTotal,
  getExaminationYear,
  getYogaExperience,
  normalizeSearchValue,
} from "./examinationResultsUtils";

const PAGE_SIZE = 25;
const FACET_LIMIT = 250;
const SEARCH_END = "\uf8ff";

const getRegistrationFacets = (registrations) => ({
  years: Array.from(new Set(registrations.map(getExaminationYear).filter(Boolean))).sort((a, b) => b - a),
  instructors: Array.from(new Set(registrations.map((item) => item.instructor).filter(Boolean).map(String))).sort(),
  institutions: Array.from(new Set(
    registrations.map((item) => item.institution || item.school).filter(Boolean).map(String)
  )).sort(),
  experiences: Array.from(new Set(registrations.map(getYogaExperience).filter(Boolean).map(String))).sort(),
});

const combineFacets = (current, incoming) => ({
  years: Array.from(new Set([...current.years, ...incoming.years])).sort((a, b) => b - a),
  instructors: Array.from(new Set([...current.instructors, ...incoming.instructors])).sort(),
  institutions: Array.from(new Set([...current.institutions, ...incoming.institutions])).sort(),
  experiences: Array.from(new Set([...current.experiences, ...incoming.experiences])).sort(),
});

const prefixFilter = (field, value) => and(
  where(field, ">=", value),
  where(field, "<=", `${value}${SEARCH_END}`)
);

const ExaminationResults = () => {
  const [filters, setFilters] = useState({
    year: "",
    instructor: "",
    institution: "",
    name: "",
    registrationNumber: "",
    experience: "",
    attendance: "",
    evaluation: "",
    search: "",
  });
  const [debouncedText, setDebouncedText] = useState({ name: "", registrationNumber: "", search: "" });
  const [facets, setFacets] = useState({ years: [], instructors: [], institutions: [], experiences: [] });
  const [registrations, setRegistrations] = useState([]);
  const [scores, setScores] = useState({});
  const [pageCursors, setPageCursors] = useState([null]);
  const [pageIndex, setPageIndex] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [total, setTotal] = useState(0);
  const [loadingFacets, setLoadingFacets] = useState(true);
  const [loadingMoreFacets, setLoadingMoreFacets] = useState(false);
  const [facetCursor, setFacetCursor] = useState(null);
  const [hasMoreFacets, setHasMoreFacets] = useState(false);
  const [loadingResults, setLoadingResults] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadFacets = async () => {
      try {
        const snapshot = await getDocs(query(collection(db, "examinationRegistrations"), limit(FACET_LIMIT)));
        if (!active) return;
        const records = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setFacets(getRegistrationFacets(records));
        setFacetCursor(snapshot.docs[snapshot.docs.length - 1] || null);
        setHasMoreFacets(snapshot.docs.length === FACET_LIMIT);
      } catch (loadError) {
        console.error("Could not load examination filter options:", loadError);
        if (active) setError("Could not load examination filters. Confirm administrator access and Firestore rules.");
      } finally {
        if (active) setLoadingFacets(false);
      }
    };
    loadFacets();
    return () => { active = false; };
  }, []);

  const loadMoreFacets = async () => {
    if (!facetCursor || loadingMoreFacets) return;
    setLoadingMoreFacets(true);
    try {
      const snapshot = await getDocs(query(
        collection(db, "examinationRegistrations"),
        startAfter(facetCursor),
        limit(FACET_LIMIT)
      ));
      const records = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      setFacets((current) => combineFacets(current, getRegistrationFacets(records)));
      setFacetCursor(snapshot.docs[snapshot.docs.length - 1] || facetCursor);
      setHasMoreFacets(snapshot.docs.length === FACET_LIMIT);
    } catch (loadError) {
      console.error("Could not load additional examination filter options:", loadError);
      setError("Could not load more filter options. Confirm administrator access and Firestore rules.");
    } finally {
      setLoadingMoreFacets(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedText({
        name: normalizeSearchValue(filters.name),
        registrationNumber: normalizeSearchValue(filters.registrationNumber),
        search: normalizeSearchValue(filters.search),
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [filters.name, filters.registrationNumber, filters.search]);

  const resetPagination = useCallback(() => {
    setPageIndex(0);
    setPageCursors([null]);
  }, []);

  const updateFilter = (field, value) => {
    setFilters((current) => ({ ...current, [field]: value }));
    resetPagination();
  };

  const constraints = useMemo(() => {
    const result = [];
    if (filters.year) result.push(where("examinationYear", "==", Number(filters.year)));
    if (filters.instructor) result.push(where("instructor", "==", filters.instructor));
    if (filters.institution) result.push(where("institution", "==", filters.institution));
    if (filters.experience) result.push(where("yogaExperience", "==", filters.experience));
    if (filters.attendance) result.push(where("attendanceStatus", "==", filters.attendance));
    if (filters.evaluation) result.push(where("evaluationStatus", "==", filters.evaluation));
    if (debouncedText.name) result.push(prefixFilter("nameSearch", debouncedText.name));
    if (debouncedText.registrationNumber) {
      result.push(prefixFilter("registrationNumberSearch", debouncedText.registrationNumber));
    }
    if (debouncedText.search) {
      result.push(or(
        prefixFilter("nameSearch", debouncedText.search),
        prefixFilter("registrationNumberSearch", debouncedText.search)
      ));
    }
    return result;
  }, [
    filters.year,
    filters.instructor,
    filters.institution,
    filters.experience,
    filters.attendance,
    filters.evaluation,
    debouncedText.name,
    debouncedText.registrationNumber,
    debouncedText.search,
  ]);

  useEffect(() => {
    let active = true;
    const loadResults = async () => {
      setLoadingResults(true);
      setError("");
      try {
        const registrationCollection = collection(db, "examinationRegistrations");
        const baseQuery = query(registrationCollection, ...constraints);
        const pageQuery = query(
          registrationCollection,
          ...constraints,
          ...(pageCursors[pageIndex] ? [startAfter(pageCursors[pageIndex])] : []),
          limit(PAGE_SIZE + 1)
        );
        const [countSnapshot, pageSnapshot] = await Promise.all([
          getCountFromServer(baseQuery),
          getDocs(pageQuery),
        ]);
        if (!active) return;

        const pageDocs = pageSnapshot.docs.slice(0, PAGE_SIZE);
        const rows = pageDocs.map((item) => ({ id: item.id, ...item.data() }));
        setRegistrations(rows);
        setHasNextPage(pageSnapshot.docs.length > PAGE_SIZE);
        setTotal(countSnapshot.data().count);
        setFacets((current) => combineFacets(current, getRegistrationFacets(rows)));

        if (rows.length) {
          const scoreSnapshot = await getDocs(query(
            collection(db, "examinationScores"),
            where(documentId(), "in", rows.map((item) => item.id))
          ));
          if (!active) return;
          const scoreMap = {};
          scoreSnapshot.docs.forEach((item) => { scoreMap[item.id] = item.data(); });
          setScores(scoreMap);
        } else {
          setScores({});
        }
      } catch (loadError) {
        console.error("Could not load independent examination registrations:", loadError);
        if (active) {
          setError(loadError.code === "failed-precondition"
            ? "A Firestore index is required for this filter combination. See the Firebase error in the browser console."
            : "Could not load examination registrations. Confirm administrator access and Firestore rules.");
          setRegistrations([]);
          setScores({});
          setTotal(0);
          setHasNextPage(false);
        }
      } finally {
        if (active) setLoadingResults(false);
      }
    };
    loadResults();
    return () => { active = false; };
  }, [constraints, pageCursors, pageIndex]);

  const rows = useMemo(() => registrations.map((registration) => {
    const score = scores[registration.id] || {};
    return {
      ...registration,
      examinationYear: getExaminationYear(registration),
      experience: getYogaExperience(registration) || "Not recorded",
      evaluationStatus: getEvaluationStatus(registration, score),
      scoreValues: getExaminationScoreValues(score, registration),
      totalMarks: getExaminationTotal(score, registration),
    };
  }), [registrations, scores]);

  const clearFilters = () => {
    setFilters({
      year: "",
      instructor: "",
      institution: "",
      name: "",
      registrationNumber: "",
      experience: "",
      attendance: "",
      evaluation: "",
      search: "",
    });
    setDebouncedText({ name: "", registrationNumber: "", search: "" });
    resetPagination();
  };

  const goToNextPage = () => {
    const lastVisible = registrations[registrations.length - 1];
    if (!lastVisible || !hasNextPage) return;
    setPageCursors((current) => [...current.slice(0, pageIndex + 1), lastVisible]);
    setPageIndex((current) => current + 1);
  };
  const isLoading = loadingFacets || loadingResults;

  return (
    <main className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-orange-50 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-3xl font-bold text-purple-700">Independent Examination Records</h1>
            <p className="mt-1 text-gray-600">Separate examination registrations, attendance, and evaluation results.</p>
          </div>
          <Link to="/admin/dashboard" className="w-fit rounded-lg border border-purple-200 bg-white px-4 py-2 text-sm font-semibold text-purple-700">
            Back to Admin Dashboard
          </Link>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        <section className="rounded-2xl bg-white p-5 shadow-lg">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-gray-800">Filter examination registrations</h2>
              <p className="text-sm text-gray-500">All filters combine. Registration does not count as examination attendance.</p>
            </div>
            <button type="button" onClick={clearFilters} className="w-fit rounded-lg border border-purple-200 px-4 py-2 text-sm font-semibold text-purple-700 hover:bg-purple-50">
              Clear filters
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-gray-700">
              Examination year
              <select value={filters.year} onChange={(event) => updateFilter("year", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All years</option>
                {facets.years.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Instructor
              <select value={filters.instructor} onChange={(event) => updateFilter("instructor", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All instructors</option>
                {facets.instructors.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700">
              School / institution
              <select value={filters.institution} onChange={(event) => updateFilter("institution", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All institutions</option>
                {facets.institutions.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Yoga experience
              <select value={filters.experience} onChange={(event) => updateFilter("experience", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All experience levels</option>
                {facets.experiences.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Student name
              <input value={filters.name} onChange={(event) => updateFilter("name", event.target.value)} placeholder="Starts with..." className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Registration number
              <input value={filters.registrationNumber} onChange={(event) => updateFilter("registrationNumber", event.target.value)} placeholder="Starts with..." className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Attendance status
              <select value={filters.attendance} onChange={(event) => updateFilter("attendance", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All attendance statuses</option>
                <option value="attended">Attended</option>
                <option value="absent">Not attended</option>
                <option value="pending">Not marked</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700">
              Evaluation status
              <select value={filters.evaluation} onChange={(event) => updateFilter("evaluation", event.target.value)} className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2">
                <option value="">All evaluation statuses</option>
                <option value="pending">Pending</option>
                <option value="in-progress">In progress</option>
                <option value="evaluated">Evaluated</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-gray-700 sm:col-span-2 lg:col-span-4">
              Search name or registration number
              <input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Type the beginning of a name or registration number..." className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" />
            </label>
          </div>
          {hasMoreFacets && (
            <button
              type="button"
              onClick={loadMoreFacets}
              disabled={loadingMoreFacets}
              className="mt-4 rounded-lg border border-purple-200 px-4 py-2 text-sm font-semibold text-purple-700 disabled:opacity-50"
            >
              {loadingMoreFacets ? "Loading filter options..." : "Load more filter options"}
            </button>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-4 text-sm">
            <p className="text-gray-600">Matching records: <strong className="text-purple-700">{total}</strong></p>
            <p className="text-gray-500">Page {pageIndex + 1} · {PAGE_SIZE} records per page</p>
          </div>
        </section>

        {isLoading ? (
          <p className="rounded-2xl bg-white p-6 text-gray-600 shadow">Loading examination registrations...</p>
        ) : rows.length === 0 ? (
          <div className="rounded-2xl bg-white p-6 text-gray-600 shadow">No examination registrations match these filters.</div>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-white shadow-lg">
            <table className="w-full min-w-[1200px] border-collapse text-sm">
              <thead className="bg-gradient-to-r from-purple-700 to-orange-500 text-white">
                <tr>
                  <th className="px-4 py-3 text-left">Certificate serial</th>
                  <th className="px-4 py-3 text-left">Student / registration no.</th>
                  <th className="px-4 py-3 text-left">Institution</th>
                  <th className="px-4 py-3 text-left">Instructor</th>
                  <th className="px-4 py-3 text-center">Exam year</th>
                  <th className="px-4 py-3 text-left">Yoga experience</th>
                  <th className="px-4 py-3 text-center">Attendance</th>
                  <th className="px-4 py-3 text-center">Evaluation</th>
                  <th className="px-4 py-3 text-center">Total marks</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id} className={index % 2 === 0 ? "bg-white" : "bg-purple-50"}>
                    <td className="px-4 py-3 font-mono font-semibold text-purple-700">{row.serialNumber || "—"}</td>
                    <td className="px-4 py-3">
                      <Link to={`/admin/examination-results/${row.id}`} className="font-semibold text-purple-700 hover:underline">
                        {row.name || "Unnamed student"}
                      </Link>
                      <p className="text-xs text-gray-500">{row.registrationNumber || "No registration number"}</p>
                    </td>
                    <td className="px-4 py-3">{row.institution || "—"}</td>
                    <td className="px-4 py-3">{row.instructor || "—"}</td>
                    <td className="px-4 py-3 text-center">{row.examinationYear || "—"}</td>
                    <td className="px-4 py-3">{row.experience}</td>
                    <td className="px-4 py-3 text-center capitalize">{row.attendanceStatus.replace("-", " ")}</td>
                    <td className="px-4 py-3 text-center capitalize">{row.evaluationStatus.replace("-", " ")}</td>
                    <td className="px-4 py-3 text-center font-bold">
                      {row.totalMarks === null ? "—" : `${row.totalMarks} / ${row.maximumMarks || 50}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <nav aria-label="Examination result pages" className="flex justify-between">
          <button type="button" onClick={() => setPageIndex((current) => Math.max(0, current - 1))} disabled={pageIndex === 0 || isLoading} className="rounded-lg border border-purple-200 bg-white px-4 py-2 text-sm font-semibold text-purple-700 disabled:opacity-40">
            Previous
          </button>
          <button type="button" onClick={goToNextPage} disabled={!hasNextPage || isLoading} className="rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            Next
          </button>
        </nav>
      </div>
    </main>
  );
};

export default ExaminationResults;
