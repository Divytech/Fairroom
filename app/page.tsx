'use client';

import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Shuffle,
  FileSpreadsheet,
  Sliders,
  Info,
  Code2,
} from 'lucide-react';
import {
  validateStudentsCsv,
  parseRoomsCsv,
  padCohortByBlock,
  generateSyntheticCohort,
  FEW_SHOT_VALIDATION_EXEMPLAR_CSV,
  isListedPreference,
  listedPreferenceRank,
} from '@/lib/fairroom/sprint1-engine';
import Sprint2Phase1Panel from '@/components/Sprint2Phase1Panel';
import Sprint3FallbackPanel from '@/components/Sprint3FallbackPanel';
import Sprint4Phase2Panel from '@/components/Sprint4Phase2Panel';

const DEFAULT_COHORT = generateSyntheticCohort(20261105, 12, ['Block-A', 'Block-B']);

export default function FairRoomSprint1Workbench() {
  const [studentsCsv, setStudentsCsv] = useState<string>(DEFAULT_COHORT.studentsCsv);
  const [roomsCsv, setRoomsCsv] = useState<string>(DEFAULT_COHORT.roomsCsv);
  const [masterSeed, setMasterSeed] = useState<number>(20261105);
  const [synthCount, setSynthCount] = useState<number>(20);
  const [synthBlocks, setSynthBlocks] = useState<string>('Block-A,Block-B');
  const [selectedBlockFilter, setSelectedBlockFilter] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('EN001');

  const validationReport = useMemo(() => validateStudentsCsv(studentsCsv), [studentsCsv]);
  const rooms = useMemo(() => parseRoomsCsv(roomsCsv), [roomsCsv]);
  const paddedByBlock = useMemo(
    () => padCohortByBlock(validationReport.sanitizedStudents, masterSeed),
    [validationReport.sanitizedStudents, masterSeed]
  );

  const blockNames = useMemo(() => Object.keys(paddedByBlock), [paddedByBlock]);

  const activeBlock =
    selectedBlockFilter !== 'ALL' && paddedByBlock[selectedBlockFilter]
      ? selectedBlockFilter
      : blockNames[0] ?? 'Block-A';

  const currentBlockPadded = useMemo(
    () => paddedByBlock[activeBlock] ?? {},
    [paddedByBlock, activeBlock]
  );

  const currentBlockStudentIds = useMemo(
    () => Object.keys(currentBlockPadded),
    [currentBlockPadded]
  );

  const effectiveSelectedStudent = currentBlockPadded[selectedStudentId]
    ? selectedStudentId
    : currentBlockStudentIds[0] ?? '';

  const selectedPaddedRecord = currentBlockPadded[effectiveSelectedStudent] ?? null;

  const handleLoadSynthetic = (seed: number, count: number, blocksList: string[]) => {
    const generated = generateSyntheticCohort(seed, count, blocksList);
    setMasterSeed(seed);
    setStudentsCsv(generated.studentsCsv);
    setRoomsCsv(generated.roomsCsv);
    setSelectedBlockFilter(blocksList[0] ?? 'ALL');
  };

  const handleLoadValidationExemplar = () => {
    setStudentsCsv(FEW_SHOT_VALIDATION_EXEMPLAR_CSV);
    setSelectedBlockFilter('Block-A');
  };

  const handleLoadAllErrorsDemo = () => {
    const allErrorsCsv = [
      'enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4',
      'EN001,Aarav Sharma,Rajesh Sharma,Block-A,EN002,EN001,,',
      'EN002,Vivaan Verma,Suresh Verma,Block-A,EN999,,,',
      '   ',
      'EN001,Duplicate Student,Father Name,Block-A,,,,',
      'EN003,Aditya Nair,Mohan Nair,Block-A,EN002,EN002,,',
      'EN004,Vihaan Patel,Ramesh Patel,Block-B,EN001,,,',
    ].join('\n');
    setStudentsCsv(allErrorsCsv);
    setSelectedBlockFilter('Block-A');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 bg-white border-b border-slate-200 sticky top-0 z-20">
        <a
          href="#ingestion"
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          FairRoom
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a
            href="#ingestion"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Ingestion
          </a>
          <a
            href="#padding"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Padding
          </a>
          <a
            href="#sprint2-phase1"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Phase 1 Irving
          </a>
          <a
            href="#sprint3-fallback"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Fallback Solvers
          </a>
          <a
            href="#sprint4-phase2"
            className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Phase 2 SD &amp; TTC
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              const blocks = synthBlocks
                .split(',')
                .map((b) => b.trim())
                .filter(Boolean);
              handleLoadSynthetic(masterSeed, synthCount, blocks.length ? blocks : ['Block-A']);
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Generate Synthetic Cohort
          </button>
        </div>
      </header>

      <main className="max-w-[1360px] w-full mx-auto px-6 py-8 space-y-10 flex-1">
        {/* Hero & Viva Guardrail Banner */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="whitespace-nowrap">Sprint 1 Workbench</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">MySQL 8 Schema</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">CSV Validation Engine</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">Deterministic Seeded Padding</span>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div className="space-y-2 max-w-3xl">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Explainable Hostel Roommate Pairing &amp; Room Allocation Engine
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ingests 8-column Google Forms student preference CSVs (no phone numbers stored),
                  flags structural errors while treating one-sided preferences as normal, and
                  constructs complete deterministic preference tables for Irving&apos;s Stable
                  Roommates solver while strictly isolating{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">
                    rawListedPrefs
                  </code>{' '}
                  from{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">
                    completePaddedPrefs
                  </code>
                  .
                </p>
              </div>

              {/* Preset Loaders */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadValidationExemplar}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Load Few-Shot Exemplar (EN001–EN003)
                </button>
                <button
                  type="button"
                  onClick={handleLoadAllErrorsDemo}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Test All 6 Error Types
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSynthetic(20261105, 20, ['Block-A'])}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Load N=20 Even Block
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSynthetic(42, 5, ['Block-A'])}
                  className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Load N=5 Odd Block (Solo Sentinel)
                </button>
              </div>
            </div>
          </div>

          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mt-6 pt-6 border-t border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Total CSV Rows</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {validationReport.totalRows}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Sanitized Students</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {validationReport.sanitizedStudents.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Validation Errors</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                  validationReport.errorCount > 0 ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {validationReport.errorCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">One-Sided Preferences (Valid Info)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {validationReport.oneSidedCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Hostel Rooms Loaded</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {rooms.length}
              </div>
            </div>
          </div>
        </section>

        {/* Section 1: CSV Ingestion & Deterministic Synthetic Parameters */}
        <section id="ingestion" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                01. CSV Ingestion &amp; Synthetic Cohort Controls
              </h2>
              <p className="text-xs text-slate-500">
                Exact 8-column header: enrollment_no,name,father_name,block,pref1,pref2,pref3,pref4
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span>Master Seed:</span>
                <input
                  type="number"
                  aria-label="Master Seed"
                  value={masterSeed}
                  onChange={(e) => setMasterSeed(Number(e.target.value) || 0)}
                  className="w-28 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span>Students (N):</span>
                <input
                  type="number"
                  aria-label="Synthetic Student Count"
                  min={2}
                  max={200}
                  value={synthCount}
                  onChange={(e) => setSynthCount(Math.max(2, Number(e.target.value) || 2))}
                  className="w-20 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <span>Blocks:</span>
                <input
                  type="text"
                  aria-label="Blocks List"
                  value={synthBlocks}
                  onChange={(e) => setSynthBlocks(e.target.value)}
                  className="w-36 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="students-csv-input"
                  className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                  <span>Students CSV Payload</span>
                </label>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {studentsCsv.split('\n').filter(Boolean).length} lines
                </span>
              </div>
              <textarea
                id="students-csv-input"
                rows={9}
                value={studentsCsv}
                onChange={(e) => setStudentsCsv(e.target.value)}
                className="w-full font-mono text-xs p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                spellCheck={false}
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="rooms-csv-input"
                  className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                >
                  <Sliders className="w-4 h-4 text-slate-500" />
                  <span>Rooms CSV Payload</span>
                </label>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {rooms.length} rooms ({rooms.filter((r) => r.accessible).length} accessible)
                </span>
              </div>
              <textarea
                id="rooms-csv-input"
                rows={9}
                value={roomsCsv}
                onChange={(e) => setRoomsCsv(e.target.value)}
                className="w-full font-mono text-xs p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                spellCheck={false}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Structured CSV Validation Report */}
        <section id="validation" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                02. CSV Validation Engine Report (CsvValidationService)
              </h2>
              <p className="text-xs text-slate-500">
                Detects EMPTY_ROW, DUPLICATE_ENROLLMENT_NO, SELF_SELECTION,
                DUPLICATE_PREFERENCE_IN_ROW, UNKNOWN_ENROLLMENT_NO, and CROSS_BLOCK_PREFERENCE.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {validationReport.isValid ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>All rows passed validation (0 errors)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-600 font-medium">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{validationReport.errorCount} validation issues detected</span>
                </span>
              )}
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="text-slate-600 font-mono tabular-nums">
                oneSidedCount = {validationReport.oneSidedCount} (normal informational metric)
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {validationReport.issues.length === 0 ? (
              <div className="p-6 text-sm text-slate-600 flex items-center justify-between">
                <div>
                  Zero blocking or preference errors found across{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {validationReport.totalRows}
                  </span>{' '}
                  student rows. One-sided preferences (
                  <span className="font-mono font-semibold text-slate-900">
                    {validationReport.oneSidedCount}
                  </span>
                  ) are accepted as valid student behavior.
                </div>
                <button
                  type="button"
                  onClick={handleLoadValidationExemplar}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Inspect Exemplar Errors
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Row #</th>
                      <th className="py-2.5 px-4">Enrollment No</th>
                      <th className="py-2.5 px-4">Field</th>
                      <th className="py-2.5 px-4">Error Type</th>
                      <th className="py-2.5 px-4">Diagnostic Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {validationReport.issues.map((issue, idx) => (
                      <tr key={`${issue.rowNumber}-${issue.field}-${idx}`} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                          {issue.rowNumber}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-900 font-medium">
                          {issue.enrollmentNo || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-600">{issue.field}</td>
                        <td className="py-2.5 px-4 font-mono font-semibold text-red-600">
                          {issue.errorType}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Deterministic Seeded-Random Preference Padding Inspector */}
        <section id="padding" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                03. Deterministic Seeded-Random Preference Padding (PreferencePaddingService)
              </h2>
              <p className="text-xs text-slate-500">
                Critical Invariant: rawListedPrefs (indices 0..k-1) are stored separately from
                completePaddedPrefs. Matching with a padded entry is strictly evaluated as
                UNLISTED_PARTNER.
              </p>
            </div>

            {/* Interactive Block Filter Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
              {blockNames.map((bName) => (
                <button
                  key={bName}
                  type="button"
                  onClick={() => setSelectedBlockFilter(bName)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeBlock === bName
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {bName} ({Object.keys(paddedByBlock[bName] ?? {}).length} participants)
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Block Padding Matrix Table */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Shuffle className="w-4 h-4 text-slate-500" />
                  <span>
                    {activeBlock} Complete Padded Rankings (Master Seed:{' '}
                    <code className="font-mono">{masterSeed}</code>)
                  </span>
                </div>
                <span className="text-xs text-slate-500">
                  Click any student row to inspect listed vs padded breakdown
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 bg-slate-50/50">
                      <th className="py-2.5 px-4">Participant</th>
                      <th className="py-2.5 px-4 text-right">Listed (k)</th>
                      <th className="py-2.5 px-4 text-right">Total Ranked</th>
                      <th className="py-2.5 px-4">rawListedPrefs (0..k-1)</th>
                      <th className="py-2.5 px-4">Seeded Padded Tail (k..N-1)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {currentBlockStudentIds.map((id) => {
                      const rec = currentBlockPadded[id];
                      const k = rec.rawListedPrefs.length;
                      const paddedTail = rec.completePaddedPrefs.slice(k);
                      const isSelected = id === effectiveSelectedStudent;
                      return (
                        <tr
                          key={id}
                          onClick={() => setSelectedStudentId(id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                            {id}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right text-emerald-700 font-medium">
                            {k}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-700">
                            {rec.completePaddedPrefs.length}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-emerald-800">
                            {k > 0 ? rec.rawListedPrefs.join(' > ') : 'None (0 listed)'}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-500 truncate max-w-xs">
                            {paddedTail.slice(0, 6).join(' > ')}
                            {paddedTail.length > 6
                              ? ` ... > ${paddedTail[paddedTail.length - 1]}`
                              : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Single-Student Invariant Verification Panel */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <div className="text-xs text-slate-500">Participant Rank Inspector</div>
                <h3 className="text-base font-bold font-mono text-slate-900 mt-0.5">
                  {selectedPaddedRecord ? selectedPaddedRecord.enrollmentNo : 'Select a student'}
                </h3>
                {selectedPaddedRecord && (
                  <div className="text-xs text-slate-500 mt-1">
                    Block: {selectedPaddedRecord.block} · Odd-Block Sentinel:{' '}
                    {selectedPaddedRecord.hasOddBlockSoloSentinel
                      ? selectedPaddedRecord.soloSentinelId
                      : 'Not needed (Even N)'}
                  </div>
                )}
              </div>

              {selectedPaddedRecord && (
                <div className="space-y-3">
                  <div className="text-xs text-slate-600">
                    RNG Seed Formula:{' '}
                    <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                      Objects.hash({masterSeed}, &quot;{selectedPaddedRecord.enrollmentNo}&quot;)
                    </code>
                  </div>

                  <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedPaddedRecord.completePaddedPrefs.map((targetId, idx) => {
                      const listed = isListedPreference(selectedPaddedRecord, targetId);
                      const listedRank = listedPreferenceRank(selectedPaddedRecord, targetId);
                      const isSentinel = targetId.startsWith('SOLO_DUMMY_');
                      return (
                        <div
                          key={targetId}
                          className="px-3 py-2 flex items-center justify-between text-xs font-mono"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-slate-400 tabular-nums w-6">#{idx + 1}</span>
                            <span className="font-semibold text-slate-900">{targetId}</span>
                          </div>
                          <div>
                            {listed ? (
                              <span className="text-emerald-700 font-semibold">
                                rawListedPrefs (pref{listedRank})
                              </span>
                            ) : isSentinel ? (
                              <span className="text-amber-700 font-medium">
                                VIRTUAL_SOLO_SENTINEL
                              </span>
                            ) : (
                              <span className="text-slate-500">UNLISTED_PARTNER (Padded)</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 4: Sprint 2 Phase 1 Core — Irving's Stable Roommates & Brute-Force Oracle */}
        <Sprint2Phase1Panel activeBlock={activeBlock} blockPadded={currentBlockPadded} />

        {/* Section 5: Sprint 3 Phase 1 Fallback — OR-Tools CP-SAT vs. Simulated Annealing */}
        <Sprint3FallbackPanel
          activeBlock={activeBlock}
          blockPadded={currentBlockPadded}
          masterSeed={masterSeed}
        />

        {/* Section 6: Sprint 4 Phase 2 Room Allocation — SD, TTC & CP-SAT Welfare Benchmark */}
        <Sprint4Phase2Panel
          activeBlock={activeBlock}
          students={validationReport.sanitizedStudents}
          rooms={rooms}
          blockPadded={currentBlockPadded}
          masterSeed={masterSeed}
        />

        {/* Section 7: Viva Claims Policy & Java 21 Architecture Summary */}
        <section id="architecture" className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-slate-700" />
            <h2 className="text-lg font-semibold text-slate-900">
              07. Pure-Java 21 Engine &amp; Viva Guardrails
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-600 leading-relaxed">
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-slate-500" />
                <span>Pure-Java Algorithm Core (com.fairroom.engine.*)</span>
              </div>
              <p>
                All ingestion, validation, and seeded preference padding records (
                <code className="font-mono">StudentRecord</code>,{' '}
                <code className="font-mono">ValidationReport</code>,{' '}
                <code className="font-mono">PaddedStudentPreferences</code>) are implemented in
                Java 21 without framework dependencies so JUnit 5 + AssertJ tests execute in
                milliseconds without booting MySQL.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-slate-900">
                Strict Mechanism Design &amp; Strategy-Proofness Scope
              </div>
              <p>
                Phase 2 mechanisms (Serial Dictatorship and Top Trading Cycles) are{' '}
                <strong>
                  strategy-proof under strict preferences, treating each paired roommate group as a
                  single composite agent
                </strong>
                . The full two-phase pipeline is never claimed to be globally strategy-proof.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="font-semibold text-slate-900">
                Accessibility &amp; Quota Handling
              </div>
              <p>
                Special needs (<code className="font-mono">needs_accessible</code>) and quotas are
                handled strictly via <strong>reserved rooms or priority ordering</strong>, because
                arbitrary side-constraints violate TTC/SD strategy-proofness guarantees.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div>FairRoom — Explainable Two-Phase Hostel Roommate Pairing &amp; Room Allocation</div>
        <div>Java 21 · Spring Boot 3.3 · MySQL 8 · React TypeScript</div>
      </footer>
    </div>
  );
}
