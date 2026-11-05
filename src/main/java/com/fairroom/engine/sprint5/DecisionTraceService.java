package com.fairroom.engine.sprint5;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase1.IrvingRoommatesSolver;
import com.fairroom.engine.phase1.Matching;
import com.fairroom.engine.phase2.PairAgent;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.RoomAssignment;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Generates structured per-student explainable decision traces (Phase 1 Roommate Explanation +
 * Phase 2 Room Allocation Explanation).
 */
@Service
public class DecisionTraceService {

    public Map<String, StudentDecisionTrace> generateCohortTraces(
            List<StudentRecord> students,
            List<RoomRecord> rooms,
            Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock,
            Map<String, IrvingRoommatesSolver.IrvingResult> irvingByBlock,
            Map<String, FallbackComparisonReport> phase1ByBlock,
            Map<String, List<PairAgent>> pairAgentsByBlock,
            Map<String, Phase2AllocationResult> phase2ByBlock
    ) {
        Map<String, StudentRecord> studentById = students.stream()
                .collect(Collectors.toMap(StudentRecord::enrollmentNo, s -> s, (a, b) -> a, LinkedHashMap::new));
        Map<String, RoomRecord> roomById = rooms.stream()
                .collect(Collectors.toMap(RoomRecord::roomId, r -> r, (a, b) -> a, LinkedHashMap::new));

        Map<String, StudentDecisionTrace> traces = new LinkedHashMap<>();

        for (StudentRecord s : students) {
            String id = s.enrollmentNo();
            String block = s.block();

            Map<String, PaddedStudentPreferences> blockPadded = paddedByBlock.getOrDefault(block, Map.of());
            PaddedStudentPreferences padded = blockPadded.get(id);
            List<String> rawListed = padded != null ? padded.rawListedPrefs() : s.nonBlankListedPreferences();

            FallbackComparisonReport p1Report = phase1ByBlock.get(block);
            IrvingRoommatesSolver.IrvingResult irvingRes = irvingByBlock.get(block);
            Matching matching = p1Report != null ? p1Report.selectedMatching() : null;

            String rawPartnerId = matching != null ? matching.partnerOf(id) : null;
            boolean isSolo = rawPartnerId == null || rawPartnerId.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX);

            String assignedPartnerId = isSolo ? "SOLO_ROOM" : rawPartnerId;
            StudentRecord partnerRecord = !isSolo ? studentById.get(rawPartnerId) : null;
            String assignedPartnerName = isSolo
                    ? "SOLO_ROOM"
                    : (partnerRecord != null ? partnerRecord.name() : rawPartnerId);

            // Determine preferenceStatus strictly from rawListedPrefs
            String preferenceStatus;
            int cutoffRankForHigherPicks;
            if (isSolo) {
                preferenceStatus = "SOLO_ROOM";
                cutoffRankForHigherPicks = rawListed.size() + 1;
            } else if (padded != null && padded.isListedPreference(rawPartnerId)) {
                int rnk = padded.listedPreferenceRank(rawPartnerId);
                preferenceStatus = "LISTED_PREF_" + rnk;
                cutoffRankForHigherPicks = rnk;
            } else {
                int idx = rawListed.indexOf(rawPartnerId);
                if (idx >= 0 && idx < 4) {
                    preferenceStatus = "LISTED_PREF_" + (idx + 1);
                    cutoffRankForHigherPicks = idx + 1;
                } else {
                    preferenceStatus = "UNLISTED_PADDED_PARTNER";
                    cutoffRankForHigherPicks = rawListed.size() + 1;
                }
            }

            // Determine exact Phase-1 algorithm badge
            String phase1Algo = resolvePhase1AlgorithmLabel(p1Report, irvingRes);

            // Explain why each higher-ranked listed preference (pref1 .. k-1) did not match with this student
            List<String> higherPrefReasons = new ArrayList<>();
            for (int i = 0; i < Math.min(rawListed.size(), cutoffRankForHigherPicks - 1); i++) {
                String targetId = rawListed.get(i);
                if (targetId.equals(rawPartnerId)) continue;

                String targetPartner = matching != null ? matching.partnerOf(targetId) : null;
                PaddedStudentPreferences targetPadded = blockPadded.get(targetId);
                List<String> targetComplete = targetPadded != null ? targetPadded.completePaddedPrefs() : List.of();
                List<String> targetRaw = targetPadded != null ? targetPadded.rawListedPrefs() : List.of();

                int targetRankOfAssigned = (targetPartner != null && targetComplete.contains(targetPartner))
                        ? targetComplete.indexOf(targetPartner) + 1
                        : -1;
                int targetRankOfMe = targetComplete.contains(id)
                        ? targetComplete.indexOf(id) + 1
                        : -1;
                boolean targetListedAssigned = targetPartner != null && targetRaw.contains(targetPartner);

                String displayTargetPartner = (targetPartner == null || targetPartner.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX))
                        ? "SOLO_ROOM"
                        : targetPartner;

                String reason;
                if (targetRankOfAssigned > 0 && targetRankOfMe > 0 && targetRankOfAssigned < targetRankOfMe) {
                    reason = String.format(
                            "Your pref%d (%s) matched with %s, whom %s ranked #%d%s ahead of your rank #%d; matching you with %s would create a blocking pair.",
                            i + 1,
                            targetId,
                            displayTargetPartner,
                            targetId,
                            targetRankOfAssigned,
                            targetListedAssigned ? " (listed preference)" : " (in complete table)",
                            targetRankOfMe,
                            targetId
                    );
                } else {
                    reason = String.format(
                            "Your pref%d (%s) matched with %s via %s stability/global blocking-pair minimization constraints.",
                            i + 1,
                            targetId,
                            displayTargetPartner,
                            phase1Algo
                    );
                }
                higherPrefReasons.add(reason);
            }

            StringBuilder p1Summary = new StringBuilder();
            if (isSolo) {
                p1Summary.append(String.format(
                        "Student %s (%s) in %s was assigned SOLO_ROOM via %s because %s has an odd number of students.",
                        id, s.name(), block, phase1Algo, block
                ));
            } else {
                p1Summary.append(String.format(
                        "Student %s (%s) matched with %s (%s) [%s] via %s.",
                        id, s.name(), assignedPartnerId, assignedPartnerName, preferenceStatus, phase1Algo
                ));
            }
            if (!higherPrefReasons.isEmpty()) {
                p1Summary.append(" Higher-ranked listed picks: ").append(String.join(" ", higherPrefReasons));
            } else if (preferenceStatus.equals("LISTED_PREF_1")) {
                p1Summary.append(" Assigned your #1 listed roommate choice.");
            } else if (rawListed.isEmpty()) {
                p1Summary.append(" You submitted 0 listed roommate preferences, so deterministic seeded padding paired you.");
            }

            // Phase 2 Room Explanation
            List<PairAgent> blockPairs = pairAgentsByBlock.getOrDefault(block, List.of());
            Phase2AllocationResult p2Res = phase2ByBlock.get(block);

            PairAgent myPair = blockPairs.stream()
                    .filter(p -> id.equals(p.studentA()) || id.equals(p.studentB()))
                    .findFirst()
                    .orElse(null);

            RoomAssignment myRoomAssign = (p2Res != null && myPair != null)
                    ? p2Res.assignments().stream()
                            .filter(a -> a.pairId().equals(myPair.pairId()))
                            .findFirst()
                            .orElse(null)
                    : null;

            String assignedRoomId = myRoomAssign != null ? myRoomAssign.roomId() : "UNASSIGNED";
            RoomRecord assignedRoom = roomById.get(assignedRoomId);
            String roomBlock = assignedRoom != null ? assignedRoom.block() : block;
            int roomFloor = assignedRoom != null ? assignedRoom.floor() : 1;
            boolean roomAccessible = assignedRoom != null && assignedRoom.accessible();
            String pairId = myPair != null ? myPair.pairId() : id;
            int pairPriorityRank = myPair != null ? myPair.priorityRank() : s.priorityRank();
            String mechanismUsed = p2Res != null ? p2Res.mechanism() : "SERIAL_DICTATORSHIP";
            int roundAllocated = myRoomAssign != null ? myRoomAssign.roundNumber() : 1;
            String ttcCyclePath = (myRoomAssign != null && myRoomAssign.ttcCycleTrace() != null)
                    ? myRoomAssign.ttcCycleTrace()
                    : "N/A";
            int assignedRoomRank = myRoomAssign != null ? myRoomAssign.assignedRoomRank() : 1;

            // Map room -> RoomAssignment for lookup of who claimed higher-ranked rooms
            Map<String, RoomAssignment> assignByRoom = new LinkedHashMap<>();
            Map<String, PairAgent> pairById = new LinkedHashMap<>();
            for (PairAgent pa : blockPairs) {
                pairById.put(pa.pairId(), pa);
            }
            if (p2Res != null) {
                for (RoomAssignment ra : p2Res.assignments()) {
                    assignByRoom.put(ra.roomId(), ra);
                }
            }

            List<String> higherRoomReasons = new ArrayList<>();
            if (myPair != null && assignedRoomRank > 1) {
                List<String> strictRooms = myPair.strictRoomPreferences();
                for (int rIdx = 0; rIdx < Math.min(strictRooms.size(), assignedRoomRank - 1); rIdx++) {
                    String betterRoomId = strictRooms.get(rIdx);
                    if (betterRoomId.equals(assignedRoomId)) continue;
                    RoomAssignment holderAssign = assignByRoom.get(betterRoomId);
                    RoomRecord betterRoomObj = roomById.get(betterRoomId);

                    if (holderAssign != null) {
                        PairAgent holderPair = pairById.get(holderAssign.pairId());
                        int holderPriority = holderPair != null ? holderPair.priorityRank() : holderAssign.roundNumber();
                        if (holderAssign.pairNeedsAccessible() && (betterRoomObj != null && betterRoomObj.accessible())) {
                            higherRoomReasons.add(String.format(
                                    "Room %s (your rank #%d) was reserved and claimed in Round %d by accessible-need Pair (%s) with Priority Rank #%d.",
                                    betterRoomId, rIdx + 1, holderAssign.roundNumber(), holderAssign.pairId(), holderPriority
                            ));
                        } else {
                            higherRoomReasons.add(String.format(
                                    "Room %s (your rank #%d) was claimed in Round %d by Pair (%s) with Priority Rank #%d.",
                                    betterRoomId, rIdx + 1, holderAssign.roundNumber(), holderAssign.pairId(), holderPriority
                            ));
                        }
                    } else if (betterRoomObj != null && betterRoomObj.accessible() && !myPair.needsAccessible()) {
                        higherRoomReasons.add(String.format(
                                "Room %s (your rank #%d) was reserved for accessible-need pairs.",
                                betterRoomId, rIdx + 1
                        ));
                    }
                }
            }

            StringBuilder p2Summary = new StringBuilder();
            p2Summary.append(String.format(
                    "Pair (%s) with Priority Rank #%d was allocated Room %s (%s, Floor %d, Accessible=%s, Room Preference Rank #%d) in Round %d via %s.",
                    pairId, pairPriorityRank, assignedRoomId, roomBlock, roomFloor, roomAccessible, assignedRoomRank, roundAllocated, mechanismUsed
            ));
            if (!"N/A".equals(ttcCyclePath)) {
                p2Summary.append(" TTC trading cycle: ").append(ttcCyclePath).append(".");
            }
            if (!higherRoomReasons.isEmpty()) {
                p2Summary.append(" Unavailable higher-ranked rooms: ").append(String.join(" ", higherRoomReasons));
            } else {
                p2Summary.append(" Assigned your #1 top-ranked room in the block.");
            }

            traces.put(id, new StudentDecisionTrace(
                    id,
                    s.name(),
                    block,
                    assignedPartnerId,
                    assignedPartnerName,
                    preferenceStatus,
                    phase1Algo,
                    Collections.unmodifiableList(rawListed),
                    Collections.unmodifiableList(higherPrefReasons),
                    p1Summary.toString(),
                    assignedRoomId,
                    roomBlock,
                    roomFloor,
                    roomAccessible,
                    pairId,
                    pairPriorityRank,
                    mechanismUsed,
                    roundAllocated,
                    ttcCyclePath,
                    assignedRoomRank,
                    Collections.unmodifiableList(higherRoomReasons),
                    p2Summary.toString()
            ));
        }

        return Collections.unmodifiableMap(traces);
    }

    private static String resolvePhase1AlgorithmLabel(
            FallbackComparisonReport p1Report,
            IrvingRoommatesSolver.IrvingResult irvingRes
    ) {
        if (p1Report == null) {
            return "IRVING_PHASE_1";
        }
        String sel = p1Report.selectedSolver();
        if ("IRVING_EXACT".equals(sel)) {
            if (irvingRes != null && !irvingRes.rotationsEliminated().isEmpty()) {
                return "IRVING_PHASE_2_ROTATION";
            }
            return "IRVING_PHASE_1";
        }
        if ("CPSAT_FALLBACK".equals(sel)) {
            return "CPSAT_MIN_BP_FALLBACK";
        }
        return "SA_MIN_BP_FALLBACK";
    }
}
