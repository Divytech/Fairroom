package com.fairroom.engine.phase1;

import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Irving's (1985) O(N^2) Two-Phase Stable Roommates Solver,
 * including David Manlove's bug-proof rotation cycle extraction (handling prefix tails before cycles).
 */
@Service
public class IrvingRoommatesSolver {

    public enum SolverStatus {
        SOLVED,
        UNSOLVABLE_PHASE_1,
        UNSOLVABLE_PHASE_2
    }

    public record RotationPair(String p, String q) {}

    public record RotationRecord(
            List<String> walkPrefixTail,
            List<RotationPair> cyclePairs,
            String description
    ) {}

    public record IrvingResult(
            SolverStatus status,
            boolean isStable,
            Matching matching,
            VerificationResult verification,
            Map<String, List<String>> phase1ReducedLists,
            Map<String, List<String>> finalReducedLists,
            List<RotationRecord> rotationsEliminated,
            List<String> traceLog
    ) {}

    private final BlockingPairVerifier verifier;

    public IrvingRoommatesSolver() {
        this.verifier = new BlockingPairVerifier();
    }

    public IrvingRoommatesSolver(BlockingPairVerifier verifier) {
        this.verifier = verifier;
    }

    public IrvingResult solve(Map<String, List<String>> preferenceMatrix) {
        List<String> agents = preferenceMatrix.keySet().stream().sorted().toList();
        int n = agents.size();
        List<String> traceLog = new ArrayList<>();
        List<RotationRecord> rotationsEliminated = new ArrayList<>();

        if (n == 0 || n % 2 != 0) {
            traceLog.add("Invalid participant count N=" + n + " (must be positive and even).");
            return new IrvingResult(
                    SolverStatus.UNSOLVABLE_PHASE_1,
                    false,
                    null,
                    null,
                    Map.of(),
                    Map.of(),
                    List.of(),
                    Collections.unmodifiableList(traceLog)
            );
        }

        // Mutable reduced preference lists and O(1) original preference rank map
        Map<String, List<String>> reduced = new LinkedHashMap<>();
        Map<String, Map<String, Integer>> rankMap = new HashMap<>(n);

        for (String u : agents) {
            List<String> orig = preferenceMatrix.getOrDefault(u, List.of());
            reduced.put(u, new ArrayList<>(orig));
            Map<String, Integer> uRank = new HashMap<>(orig.size());
            for (int i = 0; i < orig.size(); i++) {
                uRank.put(orig.get(i), i);
            }
            rankMap.put(u, uRank);
        }

        // =====================================================================
        // PHASE 1: Proposal & Symmetric Reduction
        // =====================================================================
        Map<String, String> proposerHeldBy = new HashMap<>(n);
        Map<String, String> holdingProposalTo = new HashMap<>(n);

        traceLog.add("Phase 1 started for N=" + n + " participants.");

        boolean changed = true;
        while (changed) {
            changed = false;
            for (String x : agents) {
                if (holdingProposalTo.get(x) != null) continue;

                List<String> xList = reduced.get(x);
                if (xList.isEmpty()) {
                    traceLog.add("Phase 1 terminated: " + x + "'s reduced preference list became empty.");
                    Map<String, List<String>> snap = snapshot(agents, reduced);
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_1,
                            false,
                            null,
                            null,
                            snap,
                            snap,
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }

                changed = true;
                String y = xList.get(0); // First (leftmost) student on x's current reduced list
                String z = proposerHeldBy.get(y);

                Map<String, Integer> yRanks = rankMap.get(y);
                if (z != null && yRanks.getOrDefault(z, Integer.MAX_VALUE) < yRanks.getOrDefault(x, Integer.MAX_VALUE)) {
                    // y already holds a proposal from z and prefers z over x -> y rejects x
                    removeSymmetric(reduced, x, y);
                    traceLog.add("Phase 1: " + x + " proposed to " + y + ", rejected (holds better " + z + ").");
                } else {
                    // y accepts x's proposal
                    if (z != null) {
                        holdingProposalTo.remove(z);
                    }
                    proposerHeldBy.put(y, x);
                    holdingProposalTo.put(x, y);

                    // Symmetrically delete every w strictly worse than x on y's reduced list
                    List<String> yList = reduced.get(y);
                    int xIdx = yList.indexOf(x);
                    List<String> worseThanX = new ArrayList<>(yList.subList(xIdx + 1, yList.size()));
                    for (String w : worseThanX) {
                        removeSymmetric(reduced, y, w);
                    }
                    traceLog.add("Phase 1: " + x + " proposed to " + y + ", accepted"
                            + (z != null ? " (displaced " + z + ")" : "")
                            + (!worseThanX.isEmpty() ? "; deleted " + worseThanX + " from " + y : "") + ".");
                }

                // If any student's reduced list becomes empty during Phase 1, terminate immediately
                for (String u : agents) {
                    if (reduced.get(u).isEmpty()) {
                        traceLog.add("Phase 1 terminated: " + u + "'s reduced list became empty.");
                        Map<String, List<String>> snap = snapshot(agents, reduced);
                        return new IrvingResult(
                                SolverStatus.UNSOLVABLE_PHASE_1,
                                false,
                                null,
                                null,
                                snap,
                                snap,
                                Collections.unmodifiableList(rotationsEliminated),
                                Collections.unmodifiableList(traceLog)
                        );
                    }
                }
            }
        }

        Map<String, List<String>> phase1ReducedLists = snapshot(agents, reduced);
        traceLog.add("Phase 1 complete. All " + n + " participants hold a proposal.");

        // =====================================================================
        // PHASE 2: All-or-Nothing Cycle / Rotation Elimination (Manlove Fix)
        // =====================================================================
        while (true) {
            // Find the first student a0 whose current reduced list has size >= 2
            String a0 = null;
            for (String u : agents) {
                if (reduced.get(u).size() > 1) {
                    a0 = u;
                    break;
                }
            }
            if (a0 == null) {
                break; // All reduced lists have size == 1
            }

            List<String> aSeq = new ArrayList<>();
            List<String> bSeq = new ArrayList<>();
            Map<String, Integer> firstSeenIndex = new HashMap<>();

            aSeq.add(a0);
            firstSeenIndex.put(a0, 0);

            int cycleStartIdx = -1;
            while (true) {
                String currA = aSeq.get(aSeq.size() - 1);
                List<String> currAList = reduced.get(currA);
                if (currAList.size() < 2) {
                    traceLog.add("Phase 2 terminated: " + currA + " has < 2 elements during rotation walk.");
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_2,
                            false,
                            null,
                            null,
                            phase1ReducedLists,
                            snapshot(agents, reduced),
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }

                String b_i = currAList.get(1); // second element on a_i's reduced list
                List<String> bList = reduced.get(b_i);
                if (bList.isEmpty()) {
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_2,
                            false,
                            null,
                            null,
                            phase1ReducedLists,
                            snapshot(agents, reduced),
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }

                String nextA = bList.get(bList.size() - 1); // last element on b_i's reduced list
                bSeq.add(b_i);

                if (firstSeenIndex.containsKey(nextA)) {
                    cycleStartIdx = firstSeenIndex.get(nextA);
                    break;
                }
                firstSeenIndex.put(nextA, aSeq.size());
                aSeq.add(nextA);
            }

            // Crucial Bug Fix (Avoiding Irving's 1985 Pascal Bug):
            // Extract clean cycle strictly from index s (cycleStartIdx) to m - 1, discarding prefix tail 0..s-1.
            List<String> walkPrefixTail = List.copyOf(aSeq.subList(0, cycleStartIdx));
            List<RotationPair> cyclePairs = new ArrayList<>();
            for (int idx = cycleStartIdx; idx < aSeq.size(); idx++) {
                cyclePairs.add(new RotationPair(aSeq.get(idx), bSeq.get(idx)));
            }

            String cycleDesc = cyclePairs.stream()
                    .map(pair -> "(" + pair.p() + ", " + pair.q() + ")")
                    .reduce((a, b) -> a + " -> " + b)
                    .orElse("");
            String tailDesc = !walkPrefixTail.isEmpty() ? " [prefix tail skipped: " + walkPrefixTail + "]" : "";
            String fullDesc = cycleDesc + tailDesc;
            traceLog.add("Phase 2: Eliminating rotation " + fullDesc);
            rotationsEliminated.add(new RotationRecord(walkPrefixTail, List.copyOf(cyclePairs), fullDesc));

            // Eliminate rotation rho: for each (p_i, q_i), symmetrically delete all successors of p_i on q_i's list
            // so that q_i's last choice becomes p_i (and p_i's first choice becomes q_i).
            for (RotationPair pair : cyclePairs) {
                String p = pair.p();
                String q = pair.q();
                List<String> qList = reduced.get(q);
                int pPosInQ = qList.indexOf(p);
                if (pPosInQ == -1) {
                    traceLog.add("Phase 2 terminated: " + p + " was already deleted from " + q + "'s list (odd rotation / unsolvable).");
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_2,
                            false,
                            null,
                            null,
                            phase1ReducedLists,
                            snapshot(agents, reduced),
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }
                List<String> successors = new ArrayList<>(qList.subList(pPosInQ + 1, qList.size()));
                for (String succ : successors) {
                    removeSymmetric(reduced, q, succ);
                }
            }

            // Check if any reduced list became empty
            for (String u : agents) {
                if (reduced.get(u).isEmpty()) {
                    traceLog.add("Phase 2 terminated: " + u + "'s reduced list became empty during rotation elimination.");
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_2,
                            false,
                            null,
                            null,
                            phase1ReducedLists,
                            snapshot(agents, reduced),
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }
            }

            // Check Phase 2 table invariant: first(u) = v <=> last(v) = u
            for (String u : agents) {
                String firstOfU = reduced.get(u).get(0);
                List<String> fList = reduced.get(firstOfU);
                String lastOfFirst = fList.get(fList.size() - 1);
                if (!lastOfFirst.equals(u)) {
                    traceLog.add("Phase 2 terminated: Table invariant broken for " + u + ".");
                    return new IrvingResult(
                            SolverStatus.UNSOLVABLE_PHASE_2,
                            false,
                            null,
                            null,
                            phase1ReducedLists,
                            snapshot(agents, reduced),
                            Collections.unmodifiableList(rotationsEliminated),
                            Collections.unmodifiableList(traceLog)
                    );
                }
            }
        }

        // All reduced lists have size == 1 -> construct Matching M and verify with BlockingPairVerifier
        Map<String, String> partnerMap = new LinkedHashMap<>();
        for (String u : agents) {
            if (reduced.get(u).size() != 1) {
                return new IrvingResult(
                        SolverStatus.UNSOLVABLE_PHASE_2,
                        false,
                        null,
                        null,
                        phase1ReducedLists,
                        snapshot(agents, reduced),
                        Collections.unmodifiableList(rotationsEliminated),
                        Collections.unmodifiableList(traceLog)
                );
            }
            partnerMap.put(u, reduced.get(u).get(0));
        }

        for (String u : agents) {
            String v = partnerMap.get(u);
            if (!u.equals(partnerMap.get(v))) {
                return new IrvingResult(
                        SolverStatus.UNSOLVABLE_PHASE_2,
                        false,
                        null,
                        null,
                        phase1ReducedLists,
                        snapshot(agents, reduced),
                        Collections.unmodifiableList(rotationsEliminated),
                        Collections.unmodifiableList(traceLog)
                );
            }
        }

        Matching matching = new Matching(partnerMap);
        VerificationResult verification = verifier.verify(preferenceMatrix, matching);
        if (!verification.isStable()) {
            return new IrvingResult(
                    SolverStatus.UNSOLVABLE_PHASE_2,
                    false,
                    null,
                    verification,
                    phase1ReducedLists,
                    snapshot(agents, reduced),
                    Collections.unmodifiableList(rotationsEliminated),
                    Collections.unmodifiableList(traceLog)
            );
        }

        traceLog.add("Solved: Stable matching verified with 0 blocking pairs.");
        return new IrvingResult(
                SolverStatus.SOLVED,
                true,
                matching,
                verification,
                phase1ReducedLists,
                snapshot(agents, reduced),
                Collections.unmodifiableList(rotationsEliminated),
                Collections.unmodifiableList(traceLog)
        );
    }

    private static void removeSymmetric(Map<String, List<String>> reduced, String u, String v) {
        List<String> uList = reduced.get(u);
        if (uList != null) uList.remove(v);
        List<String> vList = reduced.get(v);
        if (vList != null) vList.remove(u);
    }

    private static Map<String, List<String>> snapshot(List<String> agents, Map<String, List<String>> reduced) {
        Map<String, List<String>> snap = new LinkedHashMap<>();
        for (String u : agents) {
            snap.put(u, List.copyOf(reduced.get(u)));
        }
        return Collections.unmodifiableMap(snap);
    }
}
