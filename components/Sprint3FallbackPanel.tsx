'use client';

import React, { useState, useMemo } from 'react';
import { Flame, Cpu, Play, CheckCircle2 } from 'lucide-react';
import { PaddedStudentPreferences } from '@/lib/fairroom/sprint1-engine';
import {
  PreferenceMatrix,
  EXEMPLAR_A_UNSOLVABLE_4,
  solveIrvingRoommates,
  runBruteForceOracle,
} from '@/lib/fairroom/sprint2-engine';
import {
  orchestratePhase1Block,
  solveCpSatFallback,
  RawListedMap,
} from '@/lib/fairroom/sprint3-engine';

interface Sprint3FallbackPanelProps {
  activeBlock: string;
  blockPadded: Record<string, PaddedStudentPreferences>;
  masterSeed: number;
}

type FallbackDemoMode = 'UNSOLVABLE_4' | 'UNSOLVABLE_24' | 'ACTIVE_BLOCK';

function buildUnsolvable24(seed: number): PreferenceMatrix {
  let a = seed >>> 0;
  const nextRand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const ids = Array.from({ length: 24 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
  const rest = ids.slice(4);
  const matrix: PreferenceMatrix = {
    S01: ['S02', 'S03', 'S04', ...rest],
    S02: ['S03', 'S01', 'S04', ...rest],
    S03: ['S01', 'S02', 'S04', ...rest],
    S04: ['S01', 'S02', 'S03', ...rest],
  };

  for (let i = 4; i < 24; i++) {
    const u = ids[i];
    const others = ids.filter((v) => v !== u);
    for (let k = others.length - 1; k > 0; k--) {
      const j = Math.floor(nextRand() * (k + 1));
      const tmp = others[k];
      others[k] = others[j];
      others[j] = tmp;
    }
    matrix[u] = others;
  }
  return matrix;
}

export default function Sprint3FallbackPanel({
  activeBlock,
  blockPadded,
  masterSeed,
}: Sprint3FallbackPanelProps) {
  const [mode, setMode] = useState<FallbackDemoMode>('UNSOLVABLE_24');
  const [oracleBenchmarkStats, setOracleBenchmarkStats] = useState<{
    instances: number;
    exactMatches: number;
    elapsedMs: number;
  } | null>(null);

  const { matrix, rawMap, blockLabel } = useMemo(() => {
    if (mode === 'UNSOLVABLE_4') {
      return {
        matrix: EXEMPLAR_A_UNSOLVABLE_4,
        rawMap: undefined,
        blockLabel: 'Unsolvable N=4 Exemplar',
      };
    }
    if (mode === 'UNSOLVABLE_24') {
      return {
        matrix: buildUnsolvable24(masterSeed),
        rawMap: undefined,
        blockLabel: 'Unsolvable N=24 Medium Block',
      };
    }
    const m: PreferenceMatrix = {};
    const r: RawListedMap = {};
    for (const [id, rec] of Object.entries(blockPadded)) {
      m[id] = rec.completePaddedPrefs;
      r[id] = rec.rawListedPrefs;
    }
    return {
      matrix: m,
      rawMap: r,
      blockLabel: `${activeBlock} (N=${Object.keys(blockPadded).length})`,
    };
  }, [mode, masterSeed, activeBlock, blockPadded]);

  const orchestrated = useMemo(
    () => orchestratePhase1Block(blockLabel, matrix, masterSeed, rawMap),
    [blockLabel, matrix, masterSeed, rawMap]
  );

  const { comparisonReport } = orchestrated;
  const cpSat = comparisonReport.cpSatResult;
  const sa = comparisonReport.simulatedAnnealingResult;

  const run50UnsolvableOracleCheck = () => {
    const t0 = performance.now();
    let a = 987654321 >>> 0;
    const rng = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const sizes = [4, 6, 8];
    let found = 0;
    let exactMatches = 0;
    let attempts = 0;

    while (found < 50 && attempts < 3000) {
      attempts++;
      const n = sizes[found % sizes.length];
      const ids = Array.from({ length: n }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
      const inst: PreferenceMatrix = {};
      if (attempts % 2 === 0) {
        const rest = ids.slice(4);
        inst['S01'] = ['S02', 'S03', 'S04', ...rest];
        inst['S02'] = ['S03', 'S01', 'S04', ...rest];
        inst['S03'] = ['S01', 'S02', 'S04', ...rest];
        inst['S04'] = ['S01', 'S02', 'S03', ...rest];
        for (let i = 4; i < n; i++) {
          const u = ids[i];
          const others = ids.filter((v) => v !== u);
          for (let k = others.length - 1; k > 0; k--) {
            const j = Math.floor(rng() * (k + 1));
            const tmp = others[k];
            others[k] = others[j];
            others[j] = tmp;
          }
          inst[u] = others;
        }
      } else {
        for (const u of ids) {
          const others = ids.filter((v) => v !== u);
          for (let k = others.length - 1; k > 0; k--) {
            const j = Math.floor(rng() * (k + 1));
            const tmp = others[k];
            others[k] = others[j];
            others[j] = tmp;
          }
          inst[u] = others;
        }
      }

      if (solveIrvingRoommates(inst).isStable) continue;
      found++;
      const orc = runBruteForceOracle(inst);
      const cp = solveCpSatFallback(inst, 5.0);
      if (cp.blockingPairs === orc.minimumPossibleBlockingPairs) {
        exactMatches++;
      }
    }

    setOracleBenchmarkStats({
      instances: found,
      exactMatches,
      elapsedMs: Math.round(performance.now() - t0),
    });
  };

  return (
    <section id="sprint3-fallback" className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            05. Phase 1 Fallback Solvers — OR-Tools CP-SAT vs. Simulated Annealing (Phase1PairingOrchestrator)
          </h2>
          <p className="text-xs text-slate-500">
            When Irving&apos;s algorithm detects an unsolvable block, FairRoom benchmarks exact CP-SAT
            (W = N³) against Simulated Annealing (2-Opt swaps, T₀ = 5000, α = 0.9995) and selects the
            minimum-blocking-pair matching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('UNSOLVABLE_24')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'UNSOLVABLE_24'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Unsolvable Medium Block (N=24)
          </button>
          <button
            type="button"
            onClick={() => setMode('UNSOLVABLE_4')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'UNSOLVABLE_4'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Unsolvable Classic (N=4)
          </button>
          <button
            type="button"
            onClick={() => setMode('ACTIVE_BLOCK')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'ACTIVE_BLOCK'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active Cohort Block ({activeBlock})
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        {/* Orchestrator Decision Banner */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500">Irving Pre-Check Status</div>
            <div className="text-sm font-mono font-bold text-slate-900 mt-0.5">
              {comparisonReport.irvingStatus}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Orchestrator Selected Solver</div>
            <div className="text-sm font-mono font-bold text-emerald-700 mt-0.5 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{comparisonReport.selectedSolver}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Selected Minimum Blocking Pairs</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 mt-0.5">
              {comparisonReport.selectedBlockingPairs}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Selected Raw Preference Penalty</div>
            <div className="text-lg font-mono font-bold tabular-nums text-slate-900 mt-0.5">
              {comparisonReport.selectedRawPenalty}
            </div>
          </div>
        </div>

        {/* Side-by-Side Solver Comparison Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Solver Engine</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Blocking Pairs (Verified)</th>
                <th className="py-2.5 px-4 text-right">Raw Pref Penalty</th>
                <th className="py-2.5 px-4 text-right">Initial Greedy Energy</th>
                <th className="py-2.5 px-4 text-right">Final Energy E(M)</th>
                <th className="py-2.5 px-4 text-right">Solve Time (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs font-mono tabular-nums">
              {cpSat && (
                <tr className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-sans font-semibold text-slate-900 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-slate-600" />
                    <span>CpSatRoommatesFallbackSolver (OR-Tools CP-SAT)</span>
                  </td>
                  <td className="py-3 px-4 text-emerald-700 font-semibold">{cpSat.solverStatus}</td>
                  <td className="py-3 px-4 text-right font-bold text-slate-900">
                    {cpSat.blockingPairs}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-700">
                    {cpSat.rawPreferencePenalty}
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">—</td>
                  <td className="py-3 px-4 text-right text-slate-900">{cpSat.finalEnergy}</td>
                  <td suppressHydrationWarning className="py-3 px-4 text-right text-slate-600">
                    {cpSat.solveTimeMs} ms
                  </td>
                </tr>
              )}
              <tr className="hover:bg-slate-50">
                <td className="py-3 px-4 font-sans font-semibold text-slate-900 flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-amber-600" />
                  <span>SimulatedAnnealingRoommatesFallbackSolver (2-Opt Swaps)</span>
                </td>
                <td className="py-3 px-4 text-slate-700 font-semibold">{sa.solverStatus}</td>
                <td className="py-3 px-4 text-right font-bold text-slate-900">
                  {sa.blockingPairs}
                </td>
                <td className="py-3 px-4 text-right text-slate-700">{sa.rawPreferencePenalty}</td>
                <td className="py-3 px-4 text-right text-slate-600">
                  {sa.initialEnergy ?? sa.finalEnergy}
                </td>
                <td className="py-3 px-4 text-right text-emerald-700 font-bold">
                  {sa.finalEnergy}
                </td>
                <td suppressHydrationWarning className="py-3 px-4 text-right text-slate-600">
                  {sa.solveTimeMs} ms
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 50-Unsolvable-Instance CP-SAT vs BruteForceOracle Benchmark Runner */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">
              CP-SAT Exact Minimum-BP Verification (50 Unsolvable Instances N=4,6,8):
            </span>{' '}
            {oracleBenchmarkStats ? (
              <span className="font-mono tabular-nums">
                Verified {oracleBenchmarkStats.exactMatches} / {oracleBenchmarkStats.instances}{' '}
                unsolvable instances matched BruteForceOracle minBP in{' '}
                {oracleBenchmarkStats.elapsedMs}ms
              </span>
            ) : (
              <span>
                Click to verify CP-SAT finds minimumPossibleBlockingPairs across 50 unsolvable
                instances.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={run50UnsolvableOracleCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Run 50-Unsolvable CP-SAT vs Oracle Benchmark</span>
          </button>
        </div>
      </div>
    </section>
  );
}
