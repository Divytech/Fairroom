package com.fairroom.engine.phase1;

import com.google.ortools.Loader;
import com.google.ortools.sat.BoolVar;
import com.google.ortools.sat.CpModel;
import com.google.ortools.sat.CpSolver;
import com.google.ortools.sat.CpSolverStatus;
import com.google.ortools.sat.LinearExpr;
import com.google.ortools.sat.LinearExprBuilder;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Exact Minimum-Blocking-Pair Fallback Solver using Google OR-Tools CP-SAT (com.google.ortools.sat).
 *
 * Model Formulation:
 * - Decision variables: x_{i,j} in {0, 1} for all i != j with symmetry x_{i,j} = x_{j,i}.
 * - Degree constraint: for all i, sum_{j != i} x_{i,j} = 1.
 * - Blocking-pair indicator: bp_{u,v} in {0, 1} for all u < v.
 * - Let B(u, v) = {w != u | u prefers w to v} U {v} be partners u considers at least as good as v.
 * - Linear blocking-pair constraint:
 *     bp_{u,v} + sum_{w in B(u,v)} x_{u,w} + sum_{z in B(v,u)} x_{v,z} >= 1
 * - Objective:
 *     Minimize W * sum_{u < v} bp_{u,v} + sum_{i < j} rawRankCost(i, j) * x_{i,j}
 *   where W = N^3 and rawRankCost(i, j) in [2..12] so total secondary cost across N/2 pairs
 *   is <= 6*N < N^3 for every even N >= 4.
 */
@Service
public class CpSatRoommatesFallbackSolver {

    static {
        try {
            Loader.loadNativeLibraries();
        } catch (Throwable t) {
            // Handled gracefully if native libraries are loaded later
        }
    }

    private final BlockingPairVerifier verifier;

    public CpSatRoommatesFallbackSolver() {
        this.verifier = new BlockingPairVerifier();
    }

    public CpSatRoommatesFallbackSolver(BlockingPairVerifier verifier) {
        this.verifier = verifier;
    }

    public FallbackResult solve(Map<String, List<String>> preferenceMatrix) {
        return solve(preferenceMatrix, Map.of(), 5.0);
    }

    public FallbackResult solve(
            Map<String, List<String>> preferenceMatrix,
            Map<String, List<String>> rawListedPrefsMap,
            double timeLimitSeconds
    ) {
        long startNanos = System.nanoTime();
        List<String> agents = preferenceMatrix.keySet().stream().sorted().toList();
        int n = agents.size();
        if (n == 0 || n % 2 != 0) {
            throw new IllegalArgumentException("CpSatRoommatesFallbackSolver requires positive even N, got N=" + n);
        }

        Map<String, Integer> idxOf = new HashMap<>(n);
        for (int i = 0; i < n; i++) {
            idxOf.put(agents.get(i), i);
        }

        // rankMatrix[i][j] = 0-based position of j in i's completePaddedPrefs
        int[][] rankMatrix = new int[n][n];
        for (int i = 0; i < n; i++) {
            String u = agents.get(i);
            List<String> prefs = preferenceMatrix.getOrDefault(u, List.of());
            for (int r = 0; r < prefs.size(); r++) {
                Integer j = idxOf.get(prefs.get(r));
                if (j != null) {
                    rankMatrix[i][j] = r;
                }
            }
        }

        CpModel model = new CpModel();

        // 1. Symmetric boolean variables x[i][j] == x[j][i] for i != j
        BoolVar[][] x = new BoolVar[n][n];
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                BoolVar var = model.newBoolVar("x_" + i + "_" + j);
                x[i][j] = var;
                x[j][i] = var;
            }
        }

        // 2. Degree constraints: for all i, sum_{j != i} x_{i,j} == 1
        for (int i = 0; i < n; i++) {
            LinearExprBuilder degreeSum = LinearExpr.newBuilder();
            for (int j = 0; j < n; j++) {
                if (i != j) {
                    degreeSum.add(x[i][j]);
                }
            }
            model.addEquality(degreeSum, 1);
        }

        // 3. Blocking-pair indicator variables bp_{u,v} and linear constraints
        long W = (long) n * n * n; // Large weight W = N^3
        LinearExprBuilder objective = LinearExpr.newBuilder();

        for (int u = 0; u < n; u++) {
            for (int v = u + 1; v < n; v++) {
                BoolVar bp = model.newBoolVar("bp_" + u + "_" + v);

                // bp_{u,v} + sum_{w in B(u,v)} x_{u,w} + sum_{z in B(v,u)} x_{v,z} >= 1
                LinearExprBuilder bpConstraint = LinearExpr.newBuilder();
                bpConstraint.add(bp);

                // Add x[u][w] for all w in B(u, v) = {w != u | u prefers w to v} U {v}
                int uRankOfV = rankMatrix[u][v];
                for (int w = 0; w < n; w++) {
                    if (w != u && rankMatrix[u][w] <= uRankOfV) {
                        bpConstraint.add(x[u][w]);
                    }
                }

                // Add x[v][z] for all z in B(v, u) = {z != v | v prefers z to u} U {u}
                int vRankOfU = rankMatrix[v][u];
                for (int z = 0; z < n; z++) {
                    if (z != v && rankMatrix[v][z] <= vRankOfU) {
                        bpConstraint.add(x[v][z]);
                    }
                }

                model.addGreaterOrEqual(bpConstraint, 1);

                // Primary objective term: W * bp_{u,v}
                objective.addTerm(bp, W);

                // Secondary tie-breaking objective term: rawRankCost(u, v) * x_{u,v}
                int pairCost = computePairRawRankCost(
                        agents.get(u),
                        agents.get(v),
                        rawListedPrefsMap,
                        preferenceMatrix
                );
                objective.addTerm(x[u][v], pairCost);
            }
        }

        model.minimize(objective);

        CpSolver solver = new CpSolver();
        solver.getParameters().setMaxTimeInSeconds(timeLimitSeconds);
        solver.getParameters().setNumSearchWorkers(1); // Deterministic single-worker search

        CpSolverStatus status = solver.solve(model);

        Map<String, String> partnerMap = new LinkedHashMap<>();
        int rawPenalty = 0;

        if (status == CpSolverStatus.OPTIMAL || status == CpSolverStatus.FEASIBLE) {
            for (int i = 0; i < n; i++) {
                for (int j = i + 1; j < n; j++) {
                    if (solver.booleanValue(x[i][j])) {
                        String uId = agents.get(i);
                        String vId = agents.get(j);
                        partnerMap.put(uId, vId);
                        partnerMap.put(vId, uId);
                        rawPenalty += computePairRawRankCost(uId, vId, rawListedPrefsMap, preferenceMatrix);
                    }
                }
            }
        }

        Matching matching = new Matching(partnerMap);
        VerificationResult verification = verifier.verify(preferenceMatrix, matching);
        double solveTimeMs = (System.nanoTime() - startNanos) / 1_000_000.0;

        return new FallbackResult(
                matching,
                verification.blockingPairCount(),
                rawPenalty,
                solveTimeMs,
                status.name()
        );
    }

    /**
     * Computes raw preference penalty for an unordered pair {u, v}.
     * Each side contributes 1..4 if matched to pref1..pref4 in rawListedPrefs, or 6 if UNLISTED_PARTNER.
     * Max cost per pair is 12, so across N/2 pairs total cost <= 6*N < N^3 for all N >= 4.
     */
    public static int computePairRawRankCost(
            String u,
            String v,
            Map<String, List<String>> rawListedPrefsMap,
            Map<String, List<String>> completePrefs
    ) {
        return singleSideRawCost(u, v, rawListedPrefsMap, completePrefs)
                + singleSideRawCost(v, u, rawListedPrefsMap, completePrefs);
    }

    private static int singleSideRawCost(
            String u,
            String v,
            Map<String, List<String>> rawListedPrefsMap,
            Map<String, List<String>> completePrefs
    ) {
        if (rawListedPrefsMap != null && rawListedPrefsMap.containsKey(u)) {
            List<String> raw = rawListedPrefsMap.get(u);
            int idx = raw.indexOf(v);
            return (idx >= 0 && idx < 4) ? (idx + 1) : 6;
        }
        if (completePrefs != null && completePrefs.containsKey(u)) {
            List<String> comp = completePrefs.get(u);
            int idx = comp.indexOf(v);
            return (idx >= 0 && idx < 4) ? (idx + 1) : 6;
        }
        return 6;
    }
}
