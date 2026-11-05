'use client';

import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Search,
  Sliders,
  Play,
  FileSpreadsheet,
  ArrowRight,
  ShieldCheck,
  UserPlus,
  X,
  RotateCcw,
} from 'lucide-react';
import {
  StudentRecord,
  validateStudentsCsv,
  parseRoomsCsv,
  FEW_SHOT_VALIDATION_EXEMPLAR_CSV,
  isListedPreference,
  listedPreferenceRank,
} from '@/lib/fairroom/sprint1-engine';
import {
  AllocationRunResponse,
  StudentDecisionTrace,
  ManipulationExperimentResult,
  runFullPipelineAndBenchmarks,
  runManipulationExperiment,
  generateViva120DemoCohort,
  generateClassic4UnsolvableCounterexample,
} from '@/lib/fairroom/sprint5-engine';

export type FairRoomTabId =
  | 'tab1-validation'
  | 'tab2-phase1'
  | 'tab3-traces'
  | 'tab4-benchmarks'
  | 'tab5-sandbox';

const INITIAL_DEMO_COHORT = generateViva120DemoCohort(20261105);

export interface FairRoomDashboardProps {
  initialTab?: FairRoomTabId;
}

export default function FairRoomDashboard({
  initialTab = 'tab1-validation',
}: FairRoomDashboardProps = {}) {
  const [activeTab, setActiveTab] = useState<FairRoomTabId>(initialTab);
  const [studentsCsv, setStudentsCsv] = useState<string>(INITIAL_DEMO_COHORT.studentsCsv);
  const [roomsCsv, setRoomsCsv] = useState<string>(INITIAL_DEMO_COHORT.roomsCsv);
  const [masterSeed, setMasterSeed] = useState<number>(20261105);
  const [phase2Mechanism, setPhase2Mechanism] = useState<
    'TOP_TRADING_CYCLES' | 'SERIAL_DICTATORSHIP'
  >('TOP_TRADING_CYCLES');
  const [activePresetLabel, setActivePresetLabel] = useState<string>(
    'Solvable + Unsolvable Demo Cohort (120 Students, 3 Blocks)'
  );

  // Manual row editor state for Tab 1
  const [manualEnrollment, setManualEnrollment] = useState<string>('EN001');
  const [manualName, setManualName] = useState<string>('Aarav Sharma');
  const [manualFather, setManualFather] = useState<string>('Rajesh Sharma');
  const [manualBlock, setManualBlock] = useState<string>('Block-A');
  const [manualPref1, setManualPref1] = useState<string>('EN002');
  const [manualPref2, setManualPref2] = useState<string>('EN003');
  const [manualPref3, setManualPref3] = useState<string>('');
  const [manualPref4, setManualPref4] = useState<string>('');
  const [inspectPaddingStudentId, setInspectPaddingStudentId] = useState<string>('EN001');

  // Tab 2 block selector
  const [selectedPhase1Block, setSelectedPhase1Block] = useState<string>('Block-B');

  // Tab 3 student search & drawer state
  const [traceSearchQuery, setTraceSearchQuery] = useState<string>('');
  const [traceBlockFilter, setTraceBlockFilter] = useState<string>('ALL');
  const [selectedTraceStudentId, setSelectedTraceStudentId] = useState<string>('EN001');
  const [isTraceDrawerOpen, setIsTraceDrawerOpen] = useState<boolean>(true);

  // Tab 5 Manipulation Sandbox state
  const [sandboxStudentId, setSandboxStudentId] = useState<string>('EN014');
  const [manipPref1, setManipPref1] = useState<string>('EN003');
  const [manipPref2, setManipPref2] = useState<string>('EN008');
  const [manipPref3, setManipPref3] = useState<string>('');
  const [manipPref4, setManipPref4] = useState<string>('');
  const [manipRoomsInput, setManipRoomsInput] = useState<string>('A-309, A-205, A-101');
  const [customManipResult, setCustomManipResult] =
    useState<ManipulationExperimentResult | null>(null);

  // 1. Validate CSVs and run full two-phase pipeline + baselines deterministically
  const validationReport = useMemo(() => validateStudentsCsv(studentsCsv), [studentsCsv]);
  const parsedRooms = useMemo(() => parseRoomsCsv(roomsCsv), [roomsCsv]);

  const allocationRun: AllocationRunResponse = useMemo(() => {
    const validStudents: StudentRecord[] =
      validationReport.sanitizedStudents.length > 0
        ? validationReport.sanitizedStudents
        : INITIAL_DEMO_COHORT.students;
    const validRooms = parsedRooms.length > 0 ? parsedRooms : INITIAL_DEMO_COHORT.rooms;
    return runFullPipelineAndBenchmarks(
      'RUN-2026-1',
      validStudents,
      validRooms,
      masterSeed,
      phase2Mechanism
    );
  }, [validationReport.sanitizedStudents, parsedRooms, masterSeed, phase2Mechanism]);

  const blockNames = useMemo(
    () => Object.keys(allocationRun.phase1ByBlock),
    [allocationRun.phase1ByBlock]
  );

  const effectivePhase1Block = allocationRun.phase1ByBlock[selectedPhase1Block]
    ? selectedPhase1Block
    : blockNames[0] ?? 'Block-A';

  // Selected student decision trace for Tab 3 Drawer
  const effectiveTraceStudentId = allocationRun.decisionTraces[selectedTraceStudentId]
    ? selectedTraceStudentId
    : allocationRun.students[0]?.enrollmentNo ?? 'EN001';

  const activeDecisionTrace: StudentDecisionTrace | null =
    allocationRun.decisionTraces[effectiveTraceStudentId] ?? null;

  const filteredTraceStudents = useMemo(() => {
    const q = traceSearchQuery.trim().toLowerCase();
    return allocationRun.students.filter((s) => {
      if (traceBlockFilter !== 'ALL' && s.block !== traceBlockFilter) return false;
      if (!q) return true;
      const trace = allocationRun.decisionTraces[s.enrollmentNo];
      return (
        s.enrollmentNo.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        (trace && trace.assignedRoomId.toLowerCase().includes(q)) ||
        (trace && trace.assignedRoommateEnrollmentNo.toLowerCase().includes(q))
      );
    });
  }, [allocationRun.students, allocationRun.decisionTraces, traceSearchQuery, traceBlockFilter]);

  // Default manipulation result if user hasn't clicked "Run Manipulation Test" yet or changed student
  const effectiveSandboxStudentId = allocationRun.students.some(
    (s) => s.enrollmentNo === sandboxStudentId
  )
    ? sandboxStudentId
    : allocationRun.students[0]?.enrollmentNo ?? 'EN001';

  const activeManipulationResult: ManipulationExperimentResult = useMemo(() => {
    if (customManipResult && customManipResult.enrollmentNo === effectiveSandboxStudentId) {
      return customManipResult;
    }
    const rawRoomPrefs = manipRoomsInput
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    return runManipulationExperiment(allocationRun, {
      runId: allocationRun.runId,
      enrollmentNo: effectiveSandboxStudentId,
      manipulatedRoommatePrefs: [manipPref1, manipPref2, manipPref3, manipPref4],
      manipulatedRoomPrefs: rawRoomPrefs,
    });
  }, [
    customManipResult,
    allocationRun,
    effectiveSandboxStudentId,
    manipPref1,
    manipPref2,
    manipPref3,
    manipPref4,
    manipRoomsInput,
  ]);

  // Preset Handlers
  const handleLoadViva120Cohort = () => {
    const preset = generateViva120DemoCohort(20261105);
    setMasterSeed(20261105);
    setStudentsCsv(preset.studentsCsv);
    setRoomsCsv(preset.roomsCsv);
    setSelectedPhase1Block('Block-B');
    setSelectedTraceStudentId('EN001');
    setSandboxStudentId('EN014');
    setCustomManipResult(null);
    setActivePresetLabel('Solvable + Unsolvable Demo Cohort (120 Students, 3 Blocks)');
  };

  const handleLoadClassic4Counterexample = () => {
    const preset = generateClassic4UnsolvableCounterexample();
    setMasterSeed(20261105);
    setStudentsCsv(preset.studentsCsv);
    setRoomsCsv(preset.roomsCsv);
    setSelectedPhase1Block('Block-A');
    setSelectedTraceStudentId('EN001');
    setSandboxStudentId('EN001');
    setManipPref1('EN003');
    setManipPref2('EN002');
    setManipPref3('EN004');
    setManipPref4('');
    setManipRoomsInput('A-102, A-101');
    setCustomManipResult(null);
    setActivePresetLabel('4-Student Classic Unsolvable Counterexample (Block-A)');
  };

  const handleLoadValidationErrorsExemplar = () => {
    const allErrorsCsv = [
      'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
      'EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN001,,',
      'EN002,Vivaan Verma,Suresh Verma,Block-A,EN999,,,',
      '   ',
      'EN001,Duplicate Student,Father Name,Block-A,,,,',
      'EN003,Aditya Nair,Mohan Nair,Block-A,EN002,EN002,,',
      'EN004,Vihaan Patel,Ramesh Patel,Block-B,EN001,,,',
      'EN005,Arjun Reddy,Mahesh Reddy,Block-A,EN003,,,',
      'EN006,Sai Iyer,Dinesh Iyer,Block-A,EN005,,,',
    ].join('\n');
    setStudentsCsv(allErrorsCsv);
    setActiveTab('tab1-validation');
    setActivePresetLabel('Validation Error & One-Sided Preference Exemplar');
  };

  const handleSelectSandboxStudent = (enrollmentNo: string) => {
    setSandboxStudentId(enrollmentNo);
    const s = allocationRun.students.find((st) => st.enrollmentNo === enrollmentNo);
    const trace = allocationRun.decisionTraces[enrollmentNo];
    if (s) {
      setManipPref1(s.pref1 ?? '');
      setManipPref2(s.pref2 ?? '');
      setManipPref3(s.pref3 ?? '');
      setManipPref4(s.pref4 ?? '');
    }
    if (trace && trace.strictRoomPreferences.length >= 2) {
      const reversedTop = [...trace.strictRoomPreferences.slice(0, 3)].reverse();
      setManipRoomsInput(reversedTop.join(', '));
    }
    setCustomManipResult(null);
  };

  const handleRunManipulationTest = (e: React.FormEvent) => {
    e.preventDefault();
    const rawRoomPrefs = manipRoomsInput
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    const res = runManipulationExperiment(allocationRun, {
      runId: allocationRun.runId,
      enrollmentNo: effectiveSandboxStudentId,
      manipulatedRoommatePrefs: [manipPref1, manipPref2, manipPref3, manipPref4],
      manipulatedRoomPrefs: rawRoomPrefs,
    });
    setCustomManipResult(res);
  };

  const handleUpsertManualStudentRow = (e: React.FormEvent) => {
    e.preventDefault();
    const id = manualEnrollment.trim();
    if (!id || !manualName.trim() || !manualBlock.trim()) return;
    const newLine = `${id},${manualName.trim()},${manualFather.trim() || 'Guardian'},${manualBlock.trim()},${manualPref1.trim()},${manualPref2.trim()},${manualPref3.trim()},${manualPref4.trim()}`;
    const lines = studentsCsv.split('\n');
    const existingIdx = lines.findIndex((l) => l.trim().startsWith(`${id},`));
    if (existingIdx >= 0) {
      lines[existingIdx] = newLine;
    } else {
      lines.push(newLine);
    }
    setStudentsCsv(lines.join('\n'));
  };

  const handleCsvFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'students' | 'rooms'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'students') setStudentsCsv(reader.result);
        else setRoomsCsv(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 bg-white border-b border-slate-200 sticky top-0 z-20">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('tab1-validation');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          FairRoom
        </a>

        <nav
          aria-label="Primary Viva Navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
        >
          <button
            type="button"
            onClick={() => setActiveTab('tab1-validation')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tab1-validation'
                ? 'text-slate-900 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Data &amp; Validation
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tab2-phase1')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tab2-phase1'
                ? 'text-slate-900 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Phase 1 Pairing
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tab3-traces')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tab3-traces'
                ? 'text-slate-900 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Room Traces
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tab4-benchmarks')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tab4-benchmarks'
                ? 'text-slate-900 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Fairness Benchmarks
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tab5-sandbox')}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'tab5-sandbox'
                ? 'text-slate-900 underline underline-offset-8 decoration-2'
                : ''
            }`}
          >
            Manipulation Sandbox
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLoadViva120Cohort}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Reset 120-Student Viva Demo
          </button>
        </div>
      </header>

      <main id="top" className="max-w-[1360px] w-full mx-auto px-6 py-8 space-y-8 flex-1">
        {/* Active Cohort Status & One-Click Viva Demo Preset Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                <span>Active Cohort: {activePresetLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{allocationRun.students.length} Valid Students</span>
                <span aria-hidden="true">·</span>
                <span>{blockNames.length} Hostel Blocks</span>
                <span aria-hidden="true">·</span>
                <span>Seed {masterSeed}</span>
                <span aria-hidden="true">·</span>
                <span>Phase 2: {phase2Mechanism}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Explainable Two-Phase Hostel Roommate Pairing &amp; Room Allocation System
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                Phase 1 pairs roommates within each block via Irving&apos;s O(N²) Stable Roommates
                solver with OR-Tools CP-SAT and Simulated Annealing minimum-blocking-pair fallbacks.
                Phase 2 allocates physical hostel rooms to composite pairs via Serial Dictatorship
                (SD) and Top Trading Cycles (TTC) with accessibility reservations.
              </p>
            </div>

            {/* One-Click Viva Demo Preset Buttons */}
            <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0">
              <button
                type="button"
                onClick={handleLoadViva120Cohort}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 text-left"
              >
                Load Solvable + Unsolvable Demo Cohort (120 Students, 3 Blocks)
              </button>
              <button
                type="button"
                onClick={handleLoadClassic4Counterexample}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 text-left"
              >
                Load 4-Student Classic Unsolvable Counterexample
              </button>
              <button
                type="button"
                onClick={handleLoadValidationErrorsExemplar}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 text-left"
              >
                Load CSV Validation Error &amp; One-Sided Preference Demo
              </button>
            </div>
          </div>

          {/* 5-Tab Segmented Switcher */}
          <div
            role="tablist"
            aria-label="FairRoom Five-Tab Viva Interface"
            className="flex flex-wrap items-center gap-1 p-1.5 bg-slate-100 rounded-lg border border-slate-200"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tab1-validation'}
              onClick={() => setActiveTab('tab1-validation')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tab1-validation'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tab 1: Data Input &amp; Validation Report
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tab2-phase1'}
              onClick={() => setActiveTab('tab2-phase1')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tab2-phase1'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tab 2: Phase 1 Pairing &amp; Solver Comparison
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tab3-traces'}
              onClick={() => setActiveTab('tab3-traces')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tab3-traces'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tab 3: Phase 2 Rooms &amp; Decision Trace Drawer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tab4-benchmarks'}
              onClick={() => setActiveTab('tab4-benchmarks')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tab4-benchmarks'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tab 4: Fairness Benchmarks &amp; Claims Policy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'tab5-sandbox'}
              onClick={() => setActiveTab('tab5-sandbox')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'tab5-sandbox'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tab 5: Interactive Manipulation Sandbox
            </button>
          </div>
        </section>

        {/* ================================================================= */}
        {/* TAB 1: Data Input & Validation Report                             */}
        {/* ================================================================= */}
        {activeTab === 'tab1-validation' && (
          <section aria-label="Tab 1 Data Input and Validation Report" className="space-y-6">
            {/* Validation Report Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Validation Report Card &amp; Privacy Guardrail
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Phone numbers are strictly excluded from schema and CSV ingestion. One-sided
                    preferences are treated as normal valid inputs.
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span>Total Rows: {validationReport.totalRows}</span>
                  <span aria-hidden="true">·</span>
                  <span>Sanitized Valid: {validationReport.sanitizedStudents.length}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      validationReport.errorCount === 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-amber-700 font-semibold'
                    }
                  >
                    Errors Flagged: {validationReport.errorCount}
                  </span>
                </div>
              </div>

              {/* Informational Notice for One-Sided Preferences */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">Valid Sanitized Students</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {validationReport.sanitizedStudents.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Across {blockNames.join(', ') || '0 blocks'}
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-700 font-semibold">
                    One-Sided Preferences (Normal — Not Errors)
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {validationReport.oneSidedCount}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Student A listed B without B listing A; preserved in rawListedPrefs
                  </div>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">Structural Validation Issues</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {validationReport.errorCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {validationReport.errorCount === 0
                      ? 'All rows pass structural validation'
                      : 'Invalid tokens stripped before solver run'}
                  </div>
                </div>
              </div>

              {/* Flagged Errors Table */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-700">
                  Flagged Validation Issues ({validationReport.issues.length})
                </h3>
                {validationReport.issues.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Zero structural errors detected in current CSV. Click &ldquo;Load CSV
                      Validation Error &amp; One-Sided Preference Demo&rdquo; above to demonstrate
                      UNKNOWN_ENROLLMENT_NO, SELF_SELECTION, DUPLICATE_ENROLLMENT_NO, and EMPTY_ROW.
                    </span>
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-3 font-semibold">Row #</th>
                          <th className="py-2.5 px-3 font-semibold">Enrollment No</th>
                          <th className="py-2.5 px-3 font-semibold">Field</th>
                          <th className="py-2.5 px-3 font-semibold">Error Type</th>
                          <th className="py-2.5 px-3 font-semibold">Diagnostic Explanation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {validationReport.issues.map((issue, idx) => (
                          <tr key={`${issue.rowNumber}-${issue.field}-${idx}`}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700">
                              {issue.rowNumber}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-900">
                              {issue.enrollmentNo || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">{issue.field}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-amber-800">
                              {issue.errorType}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{issue.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* CSV Editors & Quick Manual Row Editor */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    Students &amp; Rooms CSV Input
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                      Upload students.csv
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(e) => handleCsvFileUpload(e, 'students')}
                        className="sr-only"
                      />
                    </label>
                    <label className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0">
                      Upload rooms.csv
                      <input
                        type="file"
                        accept=".csv,text/csv"
                        onChange={(e) => handleCsvFileUpload(e, 'rooms')}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setStudentsCsv(FEW_SHOT_VALIDATION_EXEMPLAR_CSV)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Load 3-Row Few-Shot CSV
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="students-csv-textarea"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      students.csv (enrollment_no,name,father_name,block,pref1..pref4)
                    </label>
                    <textarea
                      id="students-csv-textarea"
                      value={studentsCsv}
                      onChange={(e) => setStudentsCsv(e.target.value)}
                      rows={9}
                      className="w-full font-mono text-xs p-3 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="rooms-csv-textarea"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      rooms.csv (room_id,block,floor,capacity,accessible)
                    </label>
                    <textarea
                      id="rooms-csv-textarea"
                      value={roomsCsv}
                      onChange={(e) => setRoomsCsv(e.target.value)}
                      rows={9}
                      className="w-full font-mono text-xs p-3 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Quick Manual Student Row Form */}
              <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Quick Manual Row Editor
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add or update a student row directly in the active cohort CSV.
                  </p>
                </div>

                <form onSubmit={handleUpsertManualStudentRow} className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="manual-enrollment"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Enrollment No
                      </label>
                      <input
                        id="manual-enrollment"
                        type="text"
                        value={manualEnrollment}
                        onChange={(e) => setManualEnrollment(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-block"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Block
                      </label>
                      <input
                        id="manual-block"
                        type="text"
                        value={manualBlock}
                        onChange={(e) => setManualBlock(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="manual-name"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Student Name
                      </label>
                      <input
                        id="manual-name"
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-father"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        Father Name
                      </label>
                      <input
                        id="manual-father"
                        type="text"
                        value={manualFather}
                        onChange={(e) => setManualFather(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label
                        htmlFor="manual-pref1"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        pref1
                      </label>
                      <input
                        id="manual-pref1"
                        type="text"
                        value={manualPref1}
                        onChange={(e) => setManualPref1(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-pref2"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        pref2
                      </label>
                      <input
                        id="manual-pref2"
                        type="text"
                        value={manualPref2}
                        onChange={(e) => setManualPref2(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-pref3"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        pref3
                      </label>
                      <input
                        id="manual-pref3"
                        type="text"
                        value={manualPref3}
                        onChange={(e) => setManualPref3(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="manual-pref4"
                        className="block font-medium text-slate-700 mb-1"
                      >
                        pref4
                      </label>
                      <input
                        id="manual-pref4"
                        type="text"
                        value={manualPref4}
                        onChange={(e) => setManualPref4(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Upsert Student Row in CSV
                  </button>
                </form>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 2: Phase 1 Roommate Pairing & Solver Comparison               */}
        {/* ================================================================= */}
        {activeTab === 'tab2-phase1' && (
          <section
            aria-label="Tab 2 Phase 1 Roommate Pairing and Solver Comparison"
            className="space-y-6"
          >
            {/* Per-Block Summary Grid */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Phase 1 Per-Block Solver Summary &amp; Independent Blocking-Pair Verifier
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Runs Irving&apos;s (1985) O(N²) algorithm first. If a block is unsolvable, runs
                    both OR-Tools CP-SAT (exact minimum blocking pairs) and Simulated Annealing.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {blockNames.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setSelectedPhase1Block(b)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        effectivePhase1Block === b
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {blockNames.map((b) => {
                  const rep = allocationRun.phase1ByBlock[b];
                  const isIrvingSolved = rep.selectedSolver === 'IRVING_EXACT';
                  return (
                    <div
                      key={b}
                      onClick={() => setSelectedPhase1Block(b)}
                      className={`p-4 rounded-lg border cursor-pointer transition-colors ${
                        effectivePhase1Block === b
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-900 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="font-bold text-sm">{b}</span>
                        <span>N = {rep.participantCount}</span>
                      </div>
                      <div className="mt-2 text-xs font-mono">
                        Irving Status: <span className="font-semibold">{rep.irvingStatus}</span>
                      </div>
                      <div className="mt-1 text-xs font-mono">
                        Selected Solver: <span className="font-semibold">{rep.selectedSolver}</span>
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-200/30 flex items-center justify-between text-xs font-mono tabular-nums">
                        <span>
                          Blocking-Pair Verifier:{' '}
                          <strong>{rep.selectedBlockingPairs} BPs</strong>
                        </span>
                        <span>
                          {isIrvingSolved ? 'Exact Stable (0 BPs)' : 'Fallback Triggered'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Block Side-by-Side Comparison: Irving vs CP-SAT vs Simulated Annealing */}
            {(() => {
              const rep = allocationRun.phase1ByBlock[effectivePhase1Block];
              const irving = allocationRun.irvingByBlock[effectivePhase1Block];
              if (!rep || !irving) return null;

              const cpSat = rep.cpSatResult;
              const sa = rep.simulatedAnnealingResult;

              return (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {effectivePhase1Block} Side-by-Side Solver Comparison (OR-Tools CP-SAT vs.
                        Simulated Annealing)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Primary objective: Minimize Blocking Pairs (weight W = N³). Secondary
                        tie-breaker: Minimize Raw Listed Preference Rank Cost (pref1=1 .. pref4=4,
                        unlisted=6).
                      </p>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-700">
                      Blocking-Pair Verifier Audit:{' '}
                      <span className="font-semibold">
                        {rep.selectedBlockingPairs === 0
                          ? 'VERIFIED STABLE (0 Blocking Pairs)'
                          : `MINIMUM ${rep.selectedBlockingPairs} Blocking Pair(s)`}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Card 1: Irving's O(N^2) Solver */}
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-xs font-semibold text-slate-500">
                        1. Irving&apos;s Exact O(N²) Algorithm
                      </div>
                      <div className="text-lg font-bold font-mono text-slate-900">
                        {irving.isStable ? 'SOLVED (0 BPs)' : irving.status}
                      </div>
                      <div className="text-xs text-slate-600 font-mono tabular-nums space-y-1">
                        <div>
                          Rotations Eliminated: {irving.rotationsEliminated.length}
                        </div>
                        <div>
                          Trace Steps Logged: {irving.traceLog.length}
                        </div>
                      </div>
                    </div>

                    {/* Card 2: OR-Tools CP-SAT Exact Minimum-BP Fallback */}
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-xs font-semibold text-slate-500">
                        2. OR-Tools CP-SAT (Exact Min Blocking Pairs)
                      </div>
                      {cpSat ? (
                        <>
                          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                            {cpSat.blockingPairs} Blocking Pair(s) · {cpSat.solverStatus}
                          </div>
                          <div className="text-xs text-slate-600 font-mono tabular-nums space-y-1">
                            <div>Raw Listed Penalty: {cpSat.rawPreferencePenalty}</div>
                            <div>Solve Time: {cpSat.solveTimeMs} ms</div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-slate-800">
                            Bypassed (Irving Exact Found 0 BPs)
                          </div>
                          <div className="text-xs text-slate-600">
                            Switch to Block-B or load the 4-Student Unsolvable Counterexample to
                            run CP-SAT fallback live.
                          </div>
                        </>
                      )}
                    </div>

                    {/* Card 3: Simulated Annealing Heuristic */}
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-xs font-semibold text-slate-500">
                        3. Simulated Annealing (2-Opt Swap Heuristic)
                      </div>
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {sa.blockingPairs} Blocking Pair(s) · {sa.solverStatus}
                      </div>
                      <div className="text-xs text-slate-600 font-mono tabular-nums space-y-1">
                        <div>Raw Listed Penalty: {sa.rawPreferencePenalty}</div>
                        <div>Solve Time: {sa.solveTimeMs} ms</div>
                      </div>
                    </div>
                  </div>

                  {/* Phase 1 Trace Log for Active Block */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-slate-700">
                      {effectivePhase1Block} Irving Proposal &amp; Rotation Elimination Trace
                    </h4>
                    <div className="max-h-52 overflow-y-auto p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-700 space-y-1">
                      {irving.traceLog.map((line, i) => (
                        <div key={i}>
                          {i + 1}. {line}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 3: Phase 2 Room Allocation & Per-Student Decision Trace       */}
        {/* ================================================================= */}
        {activeTab === 'tab3-traces' && (
          <section
            aria-label="Tab 3 Phase 2 Room Allocation and Per-Student Decision Trace"
            className="space-y-6"
          >
            {/* Mechanism Bar & Search Controls */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Phase 2 Room Allocation &amp; Explainable Per-Student Decision Trace
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any student row below to inspect their complete Phase-1 Roommate &amp;
                    Phase-2 Room Explainable Decision Trace Drawer.
                  </p>
                </div>

                {/* Phase 2 Mechanism Selector */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-medium text-slate-600">Phase 2 Mechanism:</span>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setPhase2Mechanism('TOP_TRADING_CYCLES')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        phase2Mechanism === 'TOP_TRADING_CYCLES'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Top Trading Cycles (TTC)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase2Mechanism('SERIAL_DICTATORSHIP')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        phase2Mechanism === 'SERIAL_DICTATORSHIP'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Serial Dictatorship (SD)
                    </button>
                  </div>
                </div>
              </div>

              {/* Search & Block Filter Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    aria-label="Search students by enrollment number or name"
                    placeholder="Search student by enrollment_no (e.g. EN001, EN041) or name..."
                    value={traceSearchQuery}
                    onChange={(e) => setTraceSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setTraceBlockFilter('ALL')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      traceBlockFilter === 'ALL'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All Blocks ({allocationRun.students.length})
                  </button>
                  {blockNames.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setTraceBlockFilter(b)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        traceBlockFilter === b
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Master-Detail Split: Student Table (Left) + Explainable Decision Trace Drawer (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Student Roster Table */}
              <div
                className={`${
                  isTraceDrawerOpen ? 'lg:col-span-7' : 'lg:col-span-12'
                } bg-white border border-slate-200 rounded-xl overflow-hidden`}
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 font-mono tabular-nums">
                    Showing {filteredTraceStudents.length} of {allocationRun.students.length}{' '}
                    students
                  </span>
                  <span className="text-xs text-slate-500">
                    Click any row to open Decision Trace Drawer
                  </span>
                </div>

                <div className="max-h-[560px] overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold">Enrollment</th>
                        <th className="py-2.5 px-3 font-semibold">Student Name</th>
                        <th className="py-2.5 px-3 font-semibold">Block</th>
                        <th className="py-2.5 px-3 font-semibold">Assigned Roommate</th>
                        <th className="py-2.5 px-3 font-semibold">Match Status (Raw Prefs)</th>
                        <th className="py-2.5 px-3 font-semibold">Assigned Room</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredTraceStudents.map((s) => {
                        const trace = allocationRun.decisionTraces[s.enrollmentNo];
                        const isSelected = effectiveTraceStudentId === s.enrollmentNo;
                        const isListedHit = trace?.preferenceStatus.startsWith('LISTED_PREF_');
                        return (
                          <tr
                            key={s.enrollmentNo}
                            onClick={() => {
                              setSelectedTraceStudentId(s.enrollmentNo);
                              setIsTraceDrawerOpen(true);
                            }}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-slate-100 font-medium' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                              {s.enrollmentNo}
                            </td>
                            <td className="py-2.5 px-3 text-slate-800">{s.name}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">{s.block}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-900">
                              {trace?.assignedRoommateEnrollmentNo ?? '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              <span
                                className={
                                  isListedHit
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-slate-600'
                                }
                              >
                                {trace?.preferenceStatus === 'UNLISTED_PADDED_PARTNER'
                                  ? 'Padded Partner (Unlisted)'
                                  : trace?.preferenceStatus.replace('LISTED_PREF_', 'Matched to Listed Pref #')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900">
                              {trace?.assignedRoomId} (Rank #{trace?.assignedRoomRank})
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Explainable Decision Trace Drawer */}
              {isTraceDrawerOpen && activeDecisionTrace && (
                <aside
                  aria-label="Explainable Decision Trace Drawer"
                  className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                >
                  <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <div className="text-xs text-slate-500 font-mono">
                        Explainable Decision Trace Drawer · {activeDecisionTrace.block}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                        {activeDecisionTrace.enrollmentNo} — {activeDecisionTrace.studentName}
                      </h3>
                    </div>
                    <button
                      type="button"
                      aria-label="Close Decision Trace Drawer"
                      onClick={() => setIsTraceDrawerOpen(false)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Phase 1 Roommate Explanation Section */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        Phase 1: Roommate Pairing Explanation
                      </span>
                      <span className="font-mono text-slate-600">
                        Solver: {activeDecisionTrace.phase1AlgorithmUsed}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Assigned Roommate:</span>
                        <span className="font-mono font-bold text-slate-900">
                          {activeDecisionTrace.assignedRoommateEnrollmentNo} (
                          {activeDecisionTrace.assignedRoommateName})
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Raw Listed Prefs (pref1..4):</span>
                        <span className="font-mono text-slate-800">
                          {activeDecisionTrace.rawListedPreferences.length > 0
                            ? activeDecisionTrace.rawListedPreferences.join(', ')
                            : 'None submitted (0 picks)'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Preference Match Classification:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {activeDecisionTrace.preferenceStatus === 'UNLISTED_PADDED_PARTNER'
                            ? 'UNLISTED_PADDED_PARTNER (Padded Partner)'
                            : activeDecisionTrace.preferenceStatus}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      {activeDecisionTrace.phase1Explanation}
                    </p>

                    {activeDecisionTrace.higherRankedPreferenceExplanations.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-700">
                          Why Higher-Ranked Listed Roommate Picks Were Unavailable:
                        </div>
                        <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                          {activeDecisionTrace.higherRankedPreferenceExplanations.map(
                            (reason, idx) => (
                              <li key={idx}>{reason}</li>
                            )
                          )}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Phase 2 Room Explanation Section */}
                  <div className="space-y-3 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        Phase 2: Room Allocation Explanation
                      </span>
                      <span className="font-mono text-slate-600">
                        {activeDecisionTrace.phase2MechanismUsed} · Round{' '}
                        {activeDecisionTrace.roundAllocated}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs font-mono tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="font-sans text-slate-500">Assigned Hostel Room:</span>
                        <span className="font-bold text-slate-900">
                          {activeDecisionTrace.assignedRoomId} (Floor{' '}
                          {activeDecisionTrace.roomFloor} · Accessible:{' '}
                          {activeDecisionTrace.roomAccessible ? 'Yes' : 'No'})
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-sans text-slate-500">Composite Pair Agent:</span>
                        <span className="text-slate-900">
                          {activeDecisionTrace.pairId} · Priority Rank #
                          {activeDecisionTrace.pairPriorityRank}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="font-sans text-slate-500">Assigned Room Rank:</span>
                        <span className="font-semibold text-slate-900">
                          Rank #{activeDecisionTrace.assignedRoomRank} of{' '}
                          {activeDecisionTrace.strictRoomPreferences.length}
                        </span>
                      </div>
                      {activeDecisionTrace.ttcCyclePath !== 'N/A' && (
                        <div className="pt-1 border-t border-slate-200/70">
                          <span className="font-sans text-slate-500 block mb-1">
                            TTC Cycle Chain:
                          </span>
                          <span className="text-slate-900 break-all">
                            {activeDecisionTrace.ttcCyclePath}
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">
                      {activeDecisionTrace.phase2Explanation}
                    </p>

                    {activeDecisionTrace.higherRankedRoomExplanations.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-xs font-semibold text-slate-700">
                          Why Higher-Ranked Rooms Were Unavailable:
                        </div>
                        <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                          {activeDecisionTrace.higherRankedRoomExplanations.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </aside>
              )}
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 4: Fairness Benchmarks & Claims Policy Banner                 */}
        {/* ================================================================= */}
        {activeTab === 'tab4-benchmarks' && (
          <section
            aria-label="Tab 4 Fairness Benchmarks and Claims Policy Banner"
            className="space-y-6"
          >
            {/* Mandatory Scope & Claims Policy Box */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-slate-900 shrink-0" />
                <span>Scope &amp; Strategy-Proofness Claims Policy (Viva Guardrail)</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                Phase 2 mechanisms (Serial Dictatorship &amp; Top Trading Cycles) are
                strategy-proof under strict preferences, treating each pair as a single composite
                agent. Phase 1 is not claimed to be strategy-proof. Special needs/quotas are
                enforced via reserved rooms/priorities because arbitrary side-constraints can break
                TTC/SD guarantees.
              </p>
            </div>

            {/* Baseline Comparison Table: RANDOM vs FCFS vs FAIRROOM */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Measured Baseline Comparison: Random Allocation vs. First-Come-First-Served
                    (FCFS) vs. FairRoom
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Computed strictly on preferences students actually listed; padded completions
                    excluded. Every figure is dynamically computed from live solver runs on the
                    active cohort.
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-4 font-semibold">Pipeline / Baseline</th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Blocking Pairs (Raw Listed)
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Blocking Pairs (Complete Padded)
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        % Matched to Listed Pref 1–4
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Pref #1 / #2 / #3 / #4 Hits
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Unlisted (Padded) Partners
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Average / Worst Listed Rank
                      </th>
                      <th className="py-3 px-4 font-semibold text-right">
                        Phase 2 Avg Room Rank (% Top-1)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {allocationRun.benchmarkComparisonTable.map((row) => {
                      const isFairRoom = row.pipelineName === 'FAIRROOM_ENGINE';
                      return (
                        <tr
                          key={row.pipelineName}
                          className={isFairRoom ? 'bg-slate-900 text-white font-semibold' : ''}
                        >
                          <td className="py-3 px-4 font-sans font-semibold">
                            {row.pipelineName === 'RANDOM_BASELINE'
                              ? '1. Random Allocation (RANDOM_BASELINE)'
                              : row.pipelineName === 'FCFS_GREEDY_BASELINE'
                                ? '2. First-Come-First-Served (FCFS_GREEDY_BASELINE)'
                                : '3. FairRoom Engine (Irving + Fallback + TTC/SD)'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.blockingPairsOnRawListedPrefsOnly}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.blockingPairsOnCompleteLists}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.pctSatisfiedAmongStudentsWhoListedPrefs.toFixed(1)}%
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.matchedToListedPref1Count} / {row.matchedToListedPref2Count} /{' '}
                            {row.matchedToListedPref3Count} / {row.matchedToListedPref4Count}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.matchedToUnlistedPartnerCount}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.averageListedRankAmongMatched.toFixed(2)} / #{row.worstListedRank}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {row.avgAssignedRoomRank.toFixed(2)} ({row.pctTop1Room.toFixed(1)}%)
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Phase 2 Welfare vs. Strategy-Proofness Card (SD vs TTC vs CP-SAT Utilitarian Benchmark) */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Phase 2 Welfare vs. Strategy-Proofness Benchmark (SD &amp; TTC vs. CP-SAT
                  Utilitarian Room Assignment)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Quantifies the Cost of Strategy-Proofness across blocks: CP-SAT minimizes total
                  utilitarian room rank sum but is vulnerable to strategic preference exaggeration,
                  whereas SD and TTC have 0 successful manipulations.
                </p>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3 font-semibold">Block</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pairs</th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        SD Avg Room Rank (Violations)
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        TTC Avg Room Rank (Violations)
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        CP-SAT Utilitarian Avg Rank (Violations)
                      </th>
                      <th className="py-2.5 px-3 font-semibold text-right">
                        Cost of Strategy-Proofness (TTC)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    {Object.values(allocationRun.welfareBenchmarkByBlock).map((wb) => (
                      <tr key={wb.block}>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{wb.block}</td>
                        <td className="py-2.5 px-3 text-right">{wb.numPairs}</td>
                        <td className="py-2.5 px-3 text-right">
                          {wb.sdResult.avgRoomRank.toFixed(2)} ({wb.sdStrategyProofViolations}{' '}
                          manipulations)
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {wb.ttcResult.avgRoomRank.toFixed(2)} ({wb.ttcStrategyProofViolations}{' '}
                          manipulations)
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {wb.cpSatWelfareResult.avgRoomRank.toFixed(2)} (
                          {wb.cpSatStrategyProofViolations} manipulations)
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          +{wb.costOfStrategyProofnessTtcPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================= */}
        {/* TAB 5: Interactive Manipulation Sandbox (Viva Live Test)          */}
        {/* ================================================================= */}
        {activeTab === 'tab5-sandbox' && (
          <section
            aria-label="Tab 5 Interactive Manipulation Sandbox"
            className="space-y-6"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Form: Select Student & Edit Manipulated Preferences */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Interactive Manipulation Sandbox (Viva Live Test)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Clones the cohort in memory, replaces only the selected student&apos;s
                    preferences, re-runs with seed {masterSeed}, and grades both outcomes strictly
                    against the student&apos;s original truthful preferences.
                  </p>
                </div>

                <form onSubmit={handleRunManipulationTest} className="space-y-4 text-xs">
                  <div>
                    <label
                      htmlFor="sandbox-student-select"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Select Student (enrollment_no)
                    </label>
                    <select
                      id="sandbox-student-select"
                      value={effectiveSandboxStudentId}
                      onChange={(e) => handleSelectSandboxStudent(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 font-mono text-slate-900"
                    >
                      {allocationRun.students.map((s) => (
                        <option key={s.enrollmentNo} value={s.enrollmentNo}>
                          {s.enrollmentNo} — {s.name} ({s.block})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700">
                        Manipulated Roommate Preferences (pref1..pref4)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const s = allocationRun.students.find(
                            (st) => st.enrollmentNo === effectiveSandboxStudentId
                          );
                          if (s) {
                            setManipPref1(s.pref1 ?? '');
                            setManipPref2(s.pref2 ?? '');
                            setManipPref3(s.pref3 ?? '');
                            setManipPref4(s.pref4 ?? '');
                          }
                        }}
                        className="text-xs text-slate-600 underline hover:text-slate-900"
                      >
                        Keep Truthful Roommates (Test Phase 2 Only)
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <input
                        type="text"
                        aria-label="Manipulated pref1"
                        placeholder="pref1"
                        value={manipPref1}
                        onChange={(e) => setManipPref1(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                      <input
                        type="text"
                        aria-label="Manipulated pref2"
                        placeholder="pref2"
                        value={manipPref2}
                        onChange={(e) => setManipPref2(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                      <input
                        type="text"
                        aria-label="Manipulated pref3"
                        placeholder="pref3"
                        value={manipPref3}
                        onChange={(e) => setManipPref3(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                      <input
                        type="text"
                        aria-label="Manipulated pref4"
                        placeholder="pref4"
                        value={manipPref4}
                        onChange={(e) => setManipPref4(e.target.value)}
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="manip-rooms-input"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      Manipulated Pair Room Ranking (comma-separated room IDs)
                    </label>
                    <input
                      id="manip-rooms-input"
                      type="text"
                      value={manipRoomsInput}
                      onChange={(e) => setManipRoomsInput(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Run Manipulation Test
                  </button>
                </form>
              </div>

              {/* Right Card: Side-by-Side Truthful vs. Manipulated Outcome Card */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Truthful vs. Manipulated Outcome Card (Evaluated on True Preferences)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Student {activeManipulationResult.enrollmentNo} · Utility Ruler: Original
                      Truthful Preferences
                    </p>
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-800">
                    Phase 2 Improved:{' '}
                    {activeManipulationResult.phase2Improved ? 'YES' : 'FALSE (Strategy-Proof)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Column 1: Original Truthful Outcome */}
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                    <div className="font-bold text-slate-900">
                      1. Original Truthful Outcome
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Truthful Listed Prefs:</span>
                      <span>
                        {activeManipulationResult.truthfulRoommatePrefs.join(', ') || 'None'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Assigned Roommate:</span>
                      <span className="font-bold text-slate-900">
                        {activeManipulationResult.phase1PartnerBefore} (True Rank #
                        {activeManipulationResult.phase1TrueRankBefore})
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Assigned Hostel Room:</span>
                      <span className="font-bold text-slate-900">
                        {activeManipulationResult.phase2RoomBefore} (True Room Rank #
                        {activeManipulationResult.phase2TrueRoomRankBefore})
                      </span>
                    </div>
                  </div>

                  {/* Column 2: Manipulated Outcome */}
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                    <div className="font-bold text-slate-900">
                      2. Manipulated Outcome (Graded by True Ruler)
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Submitted Fake Prefs:</span>
                      <span>
                        {activeManipulationResult.manipulatedRoommatePrefs.join(', ') || 'None'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Roommate After Lie:</span>
                      <span className="font-bold text-slate-900">
                        {activeManipulationResult.phase1PartnerAfter} (True Rank #
                        {activeManipulationResult.phase1TrueRankAfter})
                      </span>
                    </div>
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className="font-sans text-slate-500">Hostel Room After Lie:</span>
                      <span className="font-bold text-slate-900">
                        {activeManipulationResult.phase2RoomAfter} (True Room Rank #
                        {activeManipulationResult.phase2TrueRoomRankAfter})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Diagnostic Verdict & Plain-English Explanation */}
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-700">
                    <span>
                      phase1Changed: <strong>{String(activeManipulationResult.phase1Changed)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      phase1Improved:{' '}
                      <strong>{String(activeManipulationResult.phase1Improved)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      phase2Changed: <strong>{String(activeManipulationResult.phase2Changed)}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      phase2Improved:{' '}
                      <strong>{String(activeManipulationResult.phase2Improved)}</strong>
                    </span>
                  </div>
                  <p className="text-slate-800 leading-relaxed">
                    {activeManipulationResult.explanation}
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500">
        <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            FairRoom — Explainable Two-Phase Hostel Roommate Pairing &amp; Room Allocation System
          </span>
          <span>
            Java 21 · Spring Boot 3.3 · OR-Tools CP-SAT · MySQL 8 · React + TypeScript
          </span>
        </div>
      </footer>
    </div>
  );
}
