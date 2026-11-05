package com.fairroom.engine.phase1;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Brute-Force Perfect-Matching Oracle for small even N (N <= 8).
 * Recursively enumerates all (N-1)!! perfect matchings:
 * - N = 4: 3!! = 3 matchings
 * - N = 6: 5!! = 15 matchings
 * - N = 8: 7!! = 105 matchings
 * Evaluates each matching with BlockingPairVerifier.
 */
@Service
public class BruteForceRoommatesOracle {

    private final BlockingPairVerifier verifier;

    public BruteForceRoommatesOracle() {
        this.verifier = new BlockingPairVerifier();
    }

    public BruteForceRoommatesOracle(BlockingPairVerifier verifier) {
        this.verifier = verifier;
    }

    public record OracleResult(
            boolean hasStableMatching,
            List<Matching> allStableMatchings,
            int minimumPossibleBlockingPairs,
            Matching bestFallbackMatching,
            int bestFallbackTotalRank,
            int totalMatchingsEvaluated
    ) {}

    public OracleResult evaluateAllMatchings(Map<String, List<String>> preferenceMatrix) {
        List<String> agents = preferenceMatrix.keySet().stream().sorted().toList();
        int n = agents.size();
        if (n == 0 || n % 2 != 0) {
            throw new IllegalArgumentException("BruteForceRoommatesOracle requires positive even N, got N=" + n);
        }
        if (n > 8) {
            throw new IllegalArgumentException("BruteForceRoommatesOracle is restricted to N <= 8, got N=" + n);
        }

        List<Matching> allStable = new ArrayList<>();
        int[] minBP = {Integer.MAX_VALUE};
        Matching[] bestFallback = {null};
        int[] bestTotalRank = {Integer.MAX_VALUE};
        int[] totalEvaluated = {0};

        boolean[] used = new boolean[n];
        Map<String, String> currentPartner = new LinkedHashMap<>();

        backtrack(0, agents, used, currentPartner, preferenceMatrix, allStable, minBP, bestFallback, bestTotalRank, totalEvaluated);

        return new OracleResult(
                !allStable.isEmpty(),
                Collections.unmodifiableList(allStable),
                minBP[0] == Integer.MAX_VALUE ? 0 : minBP[0],
                bestFallback[0],
                bestTotalRank[0] == Integer.MAX_VALUE ? 0 : bestTotalRank[0],
                totalEvaluated[0]
        );
    }

    private void backtrack(
            int startIdx,
            List<String> agents,
            boolean[] used,
            Map<String, String> currentPartner,
            Map<String, List<String>> prefs,
            List<Matching> allStable,
            int[] minBP,
            Matching[] bestFallback,
            int[] bestTotalRank,
            int[] totalEvaluated
    ) {
        int n = agents.size();
        int idx = startIdx;
        while (idx < n && used[idx]) {
            idx++;
        }

        if (idx >= n) {
            totalEvaluated[0]++;
            Matching candidate = new Matching(currentPartner);
            VerificationResult verification = verifier.verify(prefs, candidate);
            int bpCount = verification.blockingPairCount();
            int totalRank = computeTotalAssignedRank(agents, prefs, candidate);

            if (bpCount == 0) {
                allStable.add(candidate);
            }
            if (bpCount < minBP[0] || (bpCount == minBP[0] && totalRank < bestTotalRank[0])) {
                minBP[0] = bpCount;
                bestFallback[0] = candidate;
                bestTotalRank[0] = totalRank;
            }
            return;
        }

        String u = agents.get(idx);
        used[idx] = true;
        for (int j = idx + 1; j < n; j++) {
            if (!used[j]) {
                String v = agents.get(j);
                used[j] = true;
                currentPartner.put(u, v);
                currentPartner.put(v, u);

                backtrack(idx + 1, agents, used, currentPartner, prefs, allStable, minBP, bestFallback, bestTotalRank, totalEvaluated);

                currentPartner.remove(u);
                currentPartner.remove(v);
                used[j] = false;
            }
        }
        used[idx] = false;
    }

    private static int computeTotalAssignedRank(
            List<String> agents,
            Map<String, List<String>> prefs,
            Matching matching
    ) {
        int sum = 0;
        for (String u : agents) {
            String partner = matching.partnerOf(u);
            List<String> list = prefs.getOrDefault(u, List.of());
            int idx = list.indexOf(partner);
            sum += (idx >= 0) ? (idx + 1) : agents.size();
        }
        return sum;
    }
}
