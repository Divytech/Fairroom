package com.fairroom.engine.phase1;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Independent Blocking-Pair Verifier (Audit Oracle).
 *
 * Shares ZERO code with IrvingRoommatesSolver.
 * Definition: An unordered pair {u, v} with u != v and M(u) != v is a blocking pair iff:
 * 1. u strictly prefers v over M(u) in completePaddedPrefs, AND
 * 2. v strictly prefers u over M(v) in completePaddedPrefs.
 */
@Service
public class BlockingPairVerifier {

    public VerificationResult verify(Map<String, List<String>> preferenceMatrix, Matching matching) {
        if (preferenceMatrix == null || matching == null || matching.partnerMap().isEmpty()) {
            return new VerificationResult(false, 0, List.of());
        }

        List<String> agents = preferenceMatrix.keySet().stream()
                .sorted()
                .toList();

        // Build independent 1-based rank lookup table
        Map<String, Map<String, Integer>> rankLookup = new HashMap<>(agents.size());
        for (String u : agents) {
            List<String> prefs = preferenceMatrix.getOrDefault(u, List.of());
            Map<String, Integer> uRanks = new HashMap<>(prefs.size());
            for (int i = 0; i < prefs.size(); i++) {
                uRanks.put(prefs.get(i), i + 1);
            }
            rankLookup.put(u, uRanks);
        }

        List<BlockingPair> blockingPairs = new ArrayList<>();

        for (int i = 0; i < agents.size(); i++) {
            String u = agents.get(i);
            String partnerU = matching.partnerOf(u);
            if (partnerU == null) continue;

            Map<String, Integer> uRanks = rankLookup.get(u);
            int uRankOfPartner = uRanks.getOrDefault(partnerU, Integer.MAX_VALUE);

            for (int j = i + 1; j < agents.size(); j++) {
                String v = agents.get(j);
                if (partnerU.equals(v)) continue;

                String partnerV = matching.partnerOf(v);
                if (partnerV == null) continue;

                Map<String, Integer> vRanks = rankLookup.get(v);
                int vRankOfPartner = vRanks.getOrDefault(partnerV, Integer.MAX_VALUE);

                int uRankOfV = uRanks.getOrDefault(v, Integer.MAX_VALUE);
                int vRankOfU = vRanks.getOrDefault(u, Integer.MAX_VALUE);

                if (uRankOfV < uRankOfPartner && vRankOfU < vRankOfPartner) {
                    blockingPairs.add(new BlockingPair(
                            u, v,
                            partnerU, partnerV,
                            uRankOfV, uRankOfPartner,
                            vRankOfU, vRankOfPartner
                    ));
                }
            }
        }

        return new VerificationResult(
                blockingPairs.isEmpty(),
                blockingPairs.size(),
                Collections.unmodifiableList(blockingPairs)
        );
    }
}
