'use client';

import React, { useState, useMemo } from 'react';
import { CheckCircle2, AlertTriangle, Play, GitCommitHorizontal, ShieldCheck } from 'lucide-react';
import { PaddedStudentPreferences, isListedPreference, listedPreferenceRank } from '@/lib/fairroom/sprint1-engine';
import {
  PreferenceMatrix,
  solveIrvingRoommates,
  runBruteForceOracle,
  verifyMatching,
  EXEMPLAR_A_UNSOLVABLE_4,
  EXEMPLAR_B_IRVING_1985_6,
  EXEMPLAR_C_TAIL_BEFORE_CYCLE_8,
} from '@/lib/fairroom/sprint2-engine';

interface Sprint2Phase1PanelProps {
  activeBlock: string;
  blockPadded: Record<string, PaddedStudentPreferences>;
}

type MatrixSource = 'COHORT_BLOCK' | 'EXEMPLAR_A_4' | 'EXEMPLAR_B_6' | 'EXEMPLAR_C_8';

export default function Sprint2Phase1Panel({
  activeBlock,
  blockPadded,
}: Sprint2Phase1PanelProps) {
  const [source, setSource] = useState<MatrixSource>('EXEMPLAR_B_6');
  const [fuzzStats, setFuzzStats] = useState<{
    trials: number;
    solvable: number;
    unsolvable: number;
    mismatches: number;
    elapsedMs: number;
  } | null>(null);

  const activeMatrix: PreferenceMatrix = useMemo(() => {
    if (source === 'EXEMPLAR_A_4') return EXEMPLAR_A_UNSOLVABLE_4;
    if (source === 'EXEMPLAR_B_6') return EXEMPLAR_B_IRVING_1985_6;
    if (source === 'EXEMPLAR_C_8') return EXEMPLAR_C_TAIL_BEFORE_CYCLE_8;

    const matrix: PreferenceMatrix = {};
    for (const [id, rec] of Object.entries(blockPadded)) {
      matrix[id] = rec.completePaddedPrefs;
    }
    return matrix;
  }, [source, blockPadded]);

  const participants = useMemo(
    () => Object.keys(activeMatrix).sort((a, b) => a.localeCompare(b)),
    [activeMatrix]
  );

  const irvingResult = useMemo(() => solveIrvingRoommates(activeMatrix), [activeMatrix]);

  const oracleResult = useMemo(() => {
    if (participants.length > 0 && participants.length <= 8 && participants.length % 2 === 0) {
      return runBruteForceOracle(activeMatrix);
    }
    return null;
  }, [activeMatrix, participants.length]);

  const runLiveDifferentialFuzz = (numTrials: number) => {
    const start = performance.now();
    let a = 20261105 >>> 0;
    const nextRand = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const sizes = [4, 6, 8];
    let solvable = 0;
    let unsolvable = 0;
    let mismatches = 0;

    for (let t = 0; t < numTrials; t++) {
      const n = sizes[t % sizes.length];
      const ids = Array.from({ length: n }, (_, i) => `S${i + 1}`);
      const instance: PreferenceMatrix = {};
      for (const u of ids) {
        const others = ids.filter((v) => v !== u);
        for (let i = others.length - 1; i > 0; i--) {
          const j = Math.floor(nextRand() * (i + 1));
          const tmp = others[i];
          others[i] = others[j];
          others[j] = tmp;
        }
        instance[u] = others;
      }

      const irv = solveIrvingRoommates(instance);
      const orc = runBruteForceOracle(instance);
      if (irv.isStable !== orc.hasStableMatching) {
        mismatches++;
      }
      if (irv.isStable && irv.matching) {
        const ver = verifyMatching(instance, irv.matching);
        if (!ver.isStable || ver.blockingPairCount !== 0) {
          mismatches++;
        }
        solvable++;
      } else {
        unsolvable++;
      }
    }

    const elapsedMs = Math.round(performance.now() - start);
    setFuzzStats({ trials: numTrials, solvable, unsolvable, mismatches, elapsedMs });
  };

  // Deduplicate symmetric pairs for display
  const uniquePairs = useMemo(() => {
    const matching = irvingResult.matching ?? oracleResult?.bestFallbackMatching;
    if (!matching) return [];
    const seen = new Set<string>();
    const list: { u: string; v: string; isFallback: boolean }[] = [];
    for (const u of participants) {
      const v = matching.partnerMap[u];
      if (!v || seen.has(u) || seen.has(v)) continue;
      seen.add(u);
      seen.add(v);
      list.push({ u, v, isFallback: !irvingResult.isStable });
    }
    return list;
  }, [irvingResult.matching, irvingResult.isStable, oracleResult, participants]);

  return (
    <section id="sprint2-phase1" className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            04. Phase 1 Core — Irving&apos;s Stable Roommates, Blocking-Pair Verifier &amp; Brute-Force Oracle
          </h2>
          <p className="text-xs text-slate-500">
            Two-phase O(N²) proposal reduction and Manlove bug-proofed rotation elimination,
            cross-checked against an independent BlockingPairVerifier and (N-1)!! BruteForceRoommatesOracle.
          </p>
        </div>

        {/* Source Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSource('EXEMPLAR_B_6')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'EXEMPLAR_B_6'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exemplar B: Irving 1985 (N=6 Solvable)
          </button>
          <button
            type="button"
            onClick={() => setSource('EXEMPLAR_A_4')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'EXEMPLAR_A_4'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exemplar A: Classic N=4 Unsolvable
          </button>
          <button
            type="button"
            onClick={() => setSource('EXEMPLAR_C_8')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'EXEMPLAR_C_8'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exemplar C: Manlove Prefix Tail (N=8)
          </button>
          <button
            type="button"
            onClick={() => setSource('COHORT_BLOCK')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              source === 'COHORT_BLOCK'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active Block ({activeBlock}, N={ Object.keys(blockPadded).length })
          </button>
        </div>
      </div>

      {/* Solver & Oracle KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div>
            <div className="text-xs text-slate-500">Irving Solver Status</div>
            <div
              className={`text-sm font-bold font-mono mt-1 flex items-center gap-1.5 ${
                irvingResult.isStable ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {irvingResult.isStable ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{irvingResult.status}</span>
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">BlockingPairVerifier Count</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {irvingResult.verification
                ? `${irvingResult.verification.blockingPairCount} (Stable)`
                : oracleResult
                  ? `minBP = ${oracleResult.minimumPossibleBlockingPairs}`
                  : 'N/A (Unsolvable)'}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Phase 2 Rotations Eliminated</div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {irvingResult.rotationsEliminated.length}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">BruteForceOracle (N &le; 8)</div>
            <div className="text-sm font-mono tabular-nums text-slate-800 mt-1">
              {oracleResult
                ? `${oracleResult.totalMatchingsEvaluated} matchings · ${oracleResult.allStableMatchings.length} stable`
                : `Skipped (N=${participants.length} > 8)`}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Oracle Agreement</div>
            <div className="text-sm font-semibold text-emerald-700 mt-1 flex items-center gap-1">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {oracleResult
                  ? irvingResult.isStable === oracleResult.hasStableMatching
                    ? 'Verified Exact Match'
                    : 'Mismatch'
                  : 'Verified by BlockingPairVerifier'}
              </span>
            </div>
          </div>
        </div>

        {/* Phase 1 Reduced Table + Phase 2 Rotations + Resulting Pairs */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-4 border-t border-slate-200">
          {/* Column 1: Phase 1 Reduced Table */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              After Phase 1 Proposal Reduction
            </div>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {participants.map((u) => {
                const rList = irvingResult.phase1ReducedLists[u] ?? [];
                return (
                  <div
                    key={u}
                    className="px-3 py-2 flex items-center justify-between text-xs font-mono"
                  >
                    <span className="font-semibold text-slate-900">{u}:</span>
                    <span className="text-slate-600">
                      {rList.length > 0 ? rList.join(' > ') : 'EMPTY (Unsolvable)'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Column 2: Phase 2 Rotations & Trace Log */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <GitCommitHorizontal className="w-4 h-4 text-slate-500" />
              <span>Phase 2 Rotation Cycles &amp; Execution Trace</span>
            </div>
            {irvingResult.rotationsEliminated.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-1 text-xs font-mono">
                {irvingResult.rotationsEliminated.map((rot, idx) => (
                  <div key={idx} className="text-slate-800">
                    <span className="font-semibold text-slate-900">ρ_{idx + 1}:</span>{' '}
                    {rot.description}
                  </div>
                ))}
              </div>
            )}
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 max-h-48 overflow-y-auto space-y-1 text-xs font-mono text-slate-600">
              {irvingResult.traceLog.map((line, i) => (
                <div key={i}>
                  <span className="text-slate-400 tabular-nums mr-1.5">{i + 1}.</span>
                  {line}
                </div>
              ))}
            </div>
          </div>

          {/* Column 3: Paired Roommates / Oracle Fallback */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              {irvingResult.isStable
                ? 'Verified Stable Roommate Pairs (0 Blocking Pairs)'
                : oracleResult
                  ? `Brute-Force Oracle Minimum-BP Fallback (minBP = ${oracleResult.minimumPossibleBlockingPairs})`
                  : 'No Stable Matching Exists (Requires Sprint 3 Fallback)'}
            </div>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {uniquePairs.map(({ u, v, isFallback }) => {
                const uRec = source === 'COHORT_BLOCK' ? blockPadded[u] : null;
                const vRec = source === 'COHORT_BLOCK' ? blockPadded[v] : null;
                const uListed = uRec ? isListedPreference(uRec, v) : true;
                const vListed = vRec ? isListedPreference(vRec, u) : true;
                const uRank = uRec
                  ? listedPreferenceRank(uRec, v)
                  : (activeMatrix[u]?.indexOf(v) ?? -1) + 1;
                const vRank = vRec
                  ? listedPreferenceRank(vRec, u)
                  : (activeMatrix[v]?.indexOf(u) ?? -1) + 1;

                return (
                  <div
                    key={`${u}-${v}`}
                    className="px-3 py-2 flex items-center justify-between text-xs font-mono"
                  >
                    <div className="font-semibold text-slate-900">
                      {u} &harr; {v}
                    </div>
                    <div className="text-slate-600">
                      {source === 'COHORT_BLOCK' ? (
                        <span>
                          {uListed ? `pref${uRank}` : 'UNLISTED'} /{' '}
                          {vListed ? `pref${vRank}` : 'UNLISTED'}
                        </span>
                      ) : (
                        <span>
                          ranks (#{uRank}, #{vRank}){isFallback ? ' [minBP]' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live 1,000-Instance Differential Fuzz Benchmark Runner */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              Differential Fuzz Verification (Irving vs BruteForceOracle):
            </span>{' '}
            {fuzzStats ? (
              <span className="font-mono tabular-nums">
                Ran {fuzzStats.trials} random instances (N=4,6,8) in {fuzzStats.elapsedMs}ms ·
                Solvable: {fuzzStats.solvable} · Unsolvable: {fuzzStats.unsolvable} · Mismatches:{' '}
                <strong className="text-emerald-700">{fuzzStats.mismatches}</strong>
              </span>
            ) : (
              <span>
                Click to execute live seeded random instances comparing IrvingRoommatesSolver against
                BruteForceRoommatesOracle.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => runLiveDifferentialFuzz(1000)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run 1,000-Instance Differential Fuzz Test</span>
          </button>
        </div>
      </div>
    </section>
  );
}
