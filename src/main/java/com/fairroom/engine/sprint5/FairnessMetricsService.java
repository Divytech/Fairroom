package com.fairroom.engine.sprint5;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.BlockingPairVerifier;
import com.fairroom.engine.phase1.Matching;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.RoomAssignment;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Strict Raw-Preference Fairness & Satisfaction Evaluator.
 *
 * CRITICAL RULE:
 * Roommate preference satisfaction metrics are computed STRICTLY on rawListedPrefs (the pref1..pref4
 * columns the student actually submitted in the CSV). A padded partner from completePaddedPrefs is
 * NEVER counted as a listed preference hit.
 */
@Service
public class FairnessMetricsService {

    private final BlockingPairVerifier verifier;

    public FairnessMetricsService() {
        this.verifier = new BlockingPairVerifier();
    }

    public FairnessMetricsService(BlockingPairVerifier verifier) {
        this.verifier = verifier;
    }

    public CohortFairnessMetrics evaluateCohort(
            String pipelineName,
            List<StudentRecord> students,
            Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock,
            Map<String, Matching> phase1MatchingByBlock,
            Map<String, Phase2AllocationResult> phase2ResultByBlock
    ) {
        int totalStudents = students.size();
        int studentsWithAtLeastOneListedPref = 0;

        int pref1Count = 0;
        int pref2Count = 0;
        int pref3Count = 0;
        int pref4Count = 0;
        int unlistedPartnerCount = 0;

        int sumListedRank = 0;
        int matchedListedCount = 0;
        int worstListedRank = 0;

        for (StudentRecord s : students) {
            String id = s.enrollmentNo();
            String block = s.block();
            Map<String, PaddedStudentPreferences> blockPadded = paddedByBlock.getOrDefault(block, Map.of());
            PaddedStudentPreferences padded = blockPadded.get(id);
            List<String> rawListed = padded != null ? padded.rawListedPrefs() : s.nonBlankListedPreferences();

            if (!rawListed.isEmpty()) {
                studentsWithAtLeastOneListedPref++;
            }

            Matching matching = phase1MatchingByBlock.get(block);
            String partnerId = matching != null ? matching.partnerOf(id) : null;

            boolean isSolo = partnerId == null || partnerId.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX);
            int listedRank = -1;
            if (!isSolo) {
                if (padded != null) {
                    listedRank = padded.listedPreferenceRank(partnerId);
                } else {
                    int idx = rawListed.indexOf(partnerId);
                    listedRank = idx >= 0 ? idx + 1 : -1;
                }
            }

            if (listedRank == 1) {
                pref1Count++;
                matchedListedCount++;
                sumListedRank += 1;
                worstListedRank = Math.max(worstListedRank, 1);
            } else if (listedRank == 2) {
                pref2Count++;
                matchedListedCount++;
                sumListedRank += 2;
                worstListedRank = Math.max(worstListedRank, 2);
            } else if (listedRank == 3) {
                pref3Count++;
                matchedListedCount++;
                sumListedRank += 3;
                worstListedRank = Math.max(worstListedRank, 3);
            } else if (listedRank == 4) {
                pref4Count++;
                matchedListedCount++;
                sumListedRank += 4;
                worstListedRank = Math.max(worstListedRank, 4);
            } else {
                // Padded partner or solo room -> strictly counted as UNLISTED partner!
                unlistedPartnerCount++;
            }
        }

        double pctSatisfied = studentsWithAtLeastOneListedPref > 0
                ? Math.round((matchedListedCount * 1000.0) / studentsWithAtLeastOneListedPref) / 10.0
                : 0.0;

        double avgListedRank = matchedListedCount > 0
                ? Math.round((sumListedRank * 100.0) / matchedListedCount) / 100.0
                : 0.0;

        // Compute blockingPairsOnCompleteLists and blockingPairsOnRawListedPrefsOnly per block
        int totalCompleteBPs = 0;
        int totalRawBPs = 0;

        for (Map.Entry<String, Map<String, PaddedStudentPreferences>> entry : paddedByBlock.entrySet()) {
            String block = entry.getKey();
            Map<String, PaddedStudentPreferences> blockPadded = entry.getValue();
            Matching matching = phase1MatchingByBlock.get(block);
            if (matching == null) continue;

            Map<String, List<String>> completeMatrix = new LinkedHashMap<>();
            for (Map.Entry<String, PaddedStudentPreferences> pEntry : blockPadded.entrySet()) {
                completeMatrix.put(pEntry.getKey(), pEntry.getValue().completePaddedPrefs());
            }

            totalCompleteBPs += verifier.verify(completeMatrix, matching).blockingPairCount();
            totalRawBPs += countRawListedBlockingPairs(blockPadded, matching);
        }

        // Compute Phase 2 room allocation metrics across all blocks
        int totalRoomAssignments = 0;
        int sumRoomRank = 0;
        int worstRoomRank = 0;
        int top1Rooms = 0;
        int top3Rooms = 0;

        if (phase2ResultByBlock != null) {
            for (Phase2AllocationResult p2 : phase2ResultByBlock.values()) {
                for (RoomAssignment ra : p2.assignments()) {
                    totalRoomAssignments++;
                    sumRoomRank += ra.assignedRoomRank();
                    if (ra.assignedRoomRank() > worstRoomRank) {
                        worstRoomRank = ra.assignedRoomRank();
                    }
                    if (ra.assignedRoomRank() == 1) {
                        top1Rooms++;
                    }
                    if (ra.assignedRoomRank() <= 3) {
                        top3Rooms++;
                    }
                }
            }
        }

        int denom = Math.max(1, totalRoomAssignments);
        double avgRoomRank = totalRoomAssignments > 0
                ? Math.round((sumRoomRank * 100.0) / denom) / 100.0
                : 0.0;
        double pctTop1Room = totalRoomAssignments > 0
                ? Math.round((top1Rooms * 1000.0) / denom) / 10.0
                : 0.0;
        double pctTop3Room = totalRoomAssignments > 0
                ? Math.round((top3Rooms * 1000.0) / denom) / 10.0
                : 0.0;

        return new CohortFairnessMetrics(
                pipelineName,
                totalStudents,
                studentsWithAtLeastOneListedPref,
                pref1Count,
                pref2Count,
                pref3Count,
                pref4Count,
                unlistedPartnerCount,
                pctSatisfied,
                avgListedRank,
                worstListedRank,
                totalCompleteBPs,
                totalRawBPs,
                avgRoomRank,
                worstRoomRank,
                pctTop1Room,
                pctTop3Room
        );
    }

    /**
     * Counts blocking pairs strictly on rawListedPrefs:
     * Two real students {u, v} form a raw-listed blocking pair iff:
     * 1. u explicitly listed v in u.rawListedPrefs() AND v explicitly listed u in v.rawListedPrefs(),
     * 2. u and v are not matched to each other,
     * 3. u strictly prefers v over u's assigned partner (either u's assigned partner is unlisted,
     *    or u ranked v higher than u's assigned partner in rawListedPrefs), AND
     * 4. v strictly prefers u over v's assigned partner.
     */
    public int countRawListedBlockingPairs(
            Map<String, PaddedStudentPreferences> blockPadded,
            Matching matching
    ) {
        List<String> realStudents = blockPadded.keySet().stream()
                .filter(id -> !id.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX))
                .sorted()
                .toList();

        int rawBpCount = 0;
        for (int i = 0; i < realStudents.size(); i++) {
            String u = realStudents.get(i);
            PaddedStudentPreferences uPad = blockPadded.get(u);
            String partnerU = matching.partnerOf(u);
            int uRankPartner = (partnerU != null && uPad.isListedPreference(partnerU))
                    ? uPad.listedPreferenceRank(partnerU)
                    : Integer.MAX_VALUE;

            for (int j = i + 1; j < realStudents.size(); j++) {
                String v = realStudents.get(j);
                if (v.equals(partnerU)) continue;

                PaddedStudentPreferences vPad = blockPadded.get(v);
                if (!uPad.isListedPreference(v) || !vPad.isListedPreference(u)) {
                    continue;
                }

                String partnerV = matching.partnerOf(v);
                int vRankPartner = (partnerV != null && vPad.isListedPreference(partnerV))
                        ? vPad.listedPreferenceRank(partnerV)
                        : Integer.MAX_VALUE;

                int uRankV = uPad.listedPreferenceRank(v);
                int vRankU = vPad.listedPreferenceRank(u);

                if (uRankV < uRankPartner && vRankU < vRankPartner) {
                    rawBpCount++;
                }
            }
        }
        return rawBpCount;
    }
}
