package com.fairroom.engine.phase1;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;

/**
 * Scalable Simulated Annealing Fallback Solver for Phase 1 Roommate Pairing.
 *
 * - Initial State: Greedy pairing (mutual pref1/pref2 picks first, then remaining students).
 * - Neighborhood Move: 2-Opt Partner Swap picking two matched pairs (a, b) and (c, d)
 *   uniformly at random using new Random(seed) and swapping to (a, c), (b, d) or (a, d), (b, c).
 * - Energy Function: E(M) = 10000 * blockingPairCount(M) + rawListedPreferencePenalty(M).
 * - Metropolis Acceptance & Cooling Schedule:
 *   Default maxIterations = 25,000, T0 = 5000.0, cooling rate alpha = 0.9995,
 *   with re-heating if stuck for 3,000 steps. Tracks bestMatching and bestEnergy monotonically.
 */
@Service
public class SimulatedAnnealingRoommatesFallbackSolver {

    public static final int DEFAULT_MAX_ITERATIONS = 25_000;
    public static final double INITIAL_TEMPERATURE = 5000.0;
    public static final double COOLING_RATE = 0.9995;
    public static final int REHEAT_STAGNATION_STEPS = 3_000;

    private final BlockingPairVerifier verifier;

    public SimulatedAnnealingRoommatesFallbackSolver() {
        this.verifier = new BlockingPairVerifier();
    }

    public SimulatedAnnealingRoommatesFallbackSolver(BlockingPairVerifier verifier) {
        this.verifier = verifier;
    }

    public FallbackResult solve(Map<String, List<String>> preferenceMatrix, long seed) {
        return solve(preferenceMatrix, Map.of(), seed, DEFAULT_MAX_ITERATIONS);
    }

    public FallbackResult solve(
            Map<String, List<String>> preferenceMatrix,
            Map<String, List<String>> rawListedPrefsMap,
            long seed,
            int maxIterations
    ) {
        long startNanos = System.nanoTime();
        List<String> agents = preferenceMatrix.keySet().stream().sorted().toList();
        int n = agents.size();
        if (n == 0 || n % 2 != 0) {
            throw new IllegalArgumentException("SimulatedAnnealingRoommatesFallbackSolver requires positive even N, got N=" + n);
        }

        Matching initialMatching = buildGreedyInitialMatching(agents, preferenceMatrix, rawListedPrefsMap);
        VerificationResult initVerification = verifier.verify(preferenceMatrix, initialMatching);
        int initRawPenalty = computeTotalRawPenalty(agents, initialMatching, rawListedPrefsMap, preferenceMatrix);
        long initialEnergy = 10_000L * initVerification.blockingPairCount() + initRawPenalty;

        if (n < 4 || initVerification.blockingPairCount() == 0) {
            double elapsedMs = (System.nanoTime() - startNanos) / 1_000_000.0;
            return new FallbackResult(
                    initialMatching,
                    initVerification.blockingPairCount(),
                    initRawPenalty,
                    initialEnergy,
                    initialEnergy,
                    elapsedMs,
                    "SA_CONVERGED"
            );
        }

        Map<String, Integer> idxOf = new HashMap<>(n);
        for (int i = 0; i < n; i++) {
            idxOf.put(agents.get(i), i);
        }

        int[][] rankMatrix = new int[n][n];
        int[][] rawCostMatrix = new int[n][n];

        for (int i = 0; i < n; i++) {
            String u = agents.get(i);
            List<String> list = preferenceMatrix.getOrDefault(u, List.of());
            for (int r = 0; r < list.size(); r++) {
                Integer j = idxOf.get(list.get(r));
                if (j != null) {
                    rankMatrix[i][j] = r + 1;
                }
            }
            for (int j = 0; j < n; j++) {
                if (i != j) {
                    rawCostMatrix[i][j] = CpSatRoommatesFallbackSolver.computePairRawRankCost(
                            u, agents.get(j), rawListedPrefsMap, preferenceMatrix
                    );
                }
            }
        }

        int numPairs = n / 2;
        int[][] pairs = new int[numPairs][2];
        int[] partnerArr = new int[n];
        boolean[] visited = new boolean[n];
        int pIdx = 0;

        for (int i = 0; i < n; i++) {
            if (visited[i]) continue;
            String partnerId = initialMatching.partnerOf(agents.get(i));
            int j = idxOf.get(partnerId);
            visited[i] = true;
            visited[j] = true;
            pairs[pIdx][0] = i;
            pairs[pIdx][1] = j;
            partnerArr[i] = j;
            partnerArr[j] = i;
            pIdx++;
        }

        long currentEnergy = evaluateEnergy(n, partnerArr, rankMatrix, rawCostMatrix);
        long bestEnergy = currentEnergy;
        int[] bestPartnerArr = partnerArr.clone();

        Random rng = new Random(seed);
        double temperature = INITIAL_TEMPERATURE;
        int stepsSinceImprovement = 0;

        for (int iter = 0; iter < maxIterations; iter++) {
            int idx1 = rng.nextInt(numPairs);
            int idx2 = rng.nextInt(numPairs - 1);
            if (idx2 >= idx1) idx2++;

            int a = pairs[idx1][0];
            int b = pairs[idx1][1];
            int c = pairs[idx2][0];
            int d = pairs[idx2][1];

            boolean crossChoice = rng.nextBoolean();
            int n1u = a;
            int n1v = crossChoice ? c : d;
            int n2u = b;
            int n2v = crossChoice ? d : c;

            pairs[idx1][0] = n1u;
            pairs[idx1][1] = n1v;
            pairs[idx2][0] = n2u;
            pairs[idx2][1] = n2v;
            partnerArr[n1u] = n1v;
            partnerArr[n1v] = n1u;
            partnerArr[n2u] = n2v;
            partnerArr[n2v] = n2u;

            long candidateEnergy = evaluateEnergy(n, partnerArr, rankMatrix, rawCostMatrix);
            long deltaE = candidateEnergy - currentEnergy;

            if (deltaE <= 0 || rng.nextDouble() < Math.exp(-deltaE / Math.max(temperature, 1e-6))) {
                currentEnergy = candidateEnergy;
                if (currentEnergy < bestEnergy) {
                    bestEnergy = currentEnergy;
                    System.arraycopy(partnerArr, 0, bestPartnerArr, 0, n);
                    stepsSinceImprovement = 0;
                } else {
                    stepsSinceImprovement++;
                }
            } else {
                // Revert 2-Opt swap
                pairs[idx1][0] = a;
                pairs[idx1][1] = b;
                pairs[idx2][0] = c;
                pairs[idx2][1] = d;
                partnerArr[a] = b;
                partnerArr[b] = a;
                partnerArr[c] = d;
                partnerArr[d] = c;
                stepsSinceImprovement++;
            }

            temperature *= COOLING_RATE;
            if (stepsSinceImprovement >= REHEAT_STAGNATION_STEPS) {
                temperature = INITIAL_TEMPERATURE * 0.5;
                stepsSinceImprovement = 0;
            }
        }

        Map<String, String> bestMap = new LinkedHashMap<>(n);
        for (int i = 0; i < n; i++) {
            bestMap.put(agents.get(i), agents.get(bestPartnerArr[i]));
        }

        Matching bestMatching = new Matching(bestMap);
        VerificationResult finalVerification = verifier.verify(preferenceMatrix, bestMatching);
        int finalRawPenalty = computeTotalRawPenalty(agents, bestMatching, rawListedPrefsMap, preferenceMatrix);
        long finalEnergyVerified = 10_000L * finalVerification.blockingPairCount() + finalRawPenalty;
        double solveTimeMs = (System.nanoTime() - startNanos) / 1_000_000.0;

        return new FallbackResult(
                bestMatching,
                finalVerification.blockingPairCount(),
                finalRawPenalty,
                initialEnergy,
                finalEnergyVerified,
                solveTimeMs,
                "SA_CONVERGED"
        );
    }

    public Matching buildGreedyInitialMatching(
            List<String> agents,
            Map<String, List<String>> preferenceMatrix,
            Map<String, List<String>> rawListedPrefsMap
    ) {
        Set<String> matched = new HashSet<>();
        Map<String, String> partnerMap = new LinkedHashMap<>();

        // Pass 1: Mutual pref1/pref2 picks
        for (String u : agents) {
            if (matched.contains(u)) continue;
            List<String> uTop2 = topKPrefs(u, 2, rawListedPrefsMap, preferenceMatrix);
            for (String v : uTop2) {
                if (matched.contains(v) || !preferenceMatrix.containsKey(v)) continue;
                List<String> vTop2 = topKPrefs(v, 2, rawListedPrefsMap, preferenceMatrix);
                if (vTop2.contains(u)) {
                    matched.add(u);
                    matched.add(v);
                    partnerMap.put(u, v);
                    partnerMap.put(v, u);
                    break;
                }
            }
        }

        // Pass 2: One-sided listed preferences (pref1..4)
        for (String u : agents) {
            if (matched.contains(u)) continue;
            List<String> uTop4 = topKPrefs(u, 4, rawListedPrefsMap, preferenceMatrix);
            for (String v : uTop4) {
                if (!matched.contains(v) && !u.equals(v) && preferenceMatrix.containsKey(v)) {
                    matched.add(u);
                    matched.add(v);
                    partnerMap.put(u, v);
                    partnerMap.put(v, u);
                    break;
                }
            }
        }

        // Pass 3: Pair remaining unmatched students in deterministic order
        List<String> remaining = new ArrayList<>();
        for (String u : agents) {
            if (!matched.contains(u)) {
                remaining.add(u);
            }
        }
        for (int i = 0; i + 1 < remaining.size(); i += 2) {
            String u = remaining.get(i);
            String v = remaining.get(i + 1);
            partnerMap.put(u, v);
            partnerMap.put(v, u);
        }

        return new Matching(partnerMap);
    }

    private static List<String> topKPrefs(
            String u,
            int k,
            Map<String, List<String>> rawListedPrefsMap,
            Map<String, List<String>> preferenceMatrix
    ) {
        List<String> source = (rawListedPrefsMap != null && rawListedPrefsMap.containsKey(u))
                ? rawListedPrefsMap.get(u)
                : preferenceMatrix.getOrDefault(u, List.of());
        return source.subList(0, Math.min(k, source.size()));
    }

    private static long evaluateEnergy(int n, int[] partnerArr, int[][] rankMatrix, int[][] rawCostMatrix) {
        int bp = 0;
        int raw = 0;
        for (int i = 0; i < n; i++) {
            int pI = partnerArr[i];
            if (i < pI) {
                raw += rawCostMatrix[i][pI];
            }
            int rankPartnerI = rankMatrix[i][pI];
            for (int j = i + 1; j < n; j++) {
                if (pI == j) continue;
                if (rankMatrix[i][j] < rankPartnerI) {
                    int pJ = partnerArr[j];
                    if (rankMatrix[j][i] < rankMatrix[j][pJ]) {
                        bp++;
                    }
                }
            }
        }
        return 10_000L * bp + raw;
    }

    public static int computeTotalRawPenalty(
            List<String> agents,
            Matching matching,
            Map<String, List<String>> rawListedPrefsMap,
            Map<String, List<String>> preferenceMatrix
    ) {
        int sum = 0;
        for (String u : agents) {
            String v = matching.partnerOf(u);
            if (v != null && u.compareTo(v) < 0) {
                sum += CpSatRoommatesFallbackSolver.computePairRawRankCost(
                        u, v, rawListedPrefsMap, preferenceMatrix
                );
            }
        }
        return sum;
    }
}
