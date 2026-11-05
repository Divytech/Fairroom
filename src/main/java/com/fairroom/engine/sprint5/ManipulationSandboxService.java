package com.fairroom.engine.sprint5;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase1.Phase1PairingOrchestrator;
import com.fairroom.engine.phase2.PairAgent;
import com.fairroom.engine.phase2.PairAgentBuilder;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.SerialDictatorshipRoomSolver;
import com.fairroom.engine.phase2.TopTradingCyclesRoomSolver;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Interactive Manipulation Sandbox Service.
 *
 * Clones the cohort in memory, replaces only the target student's preferences with the manipulated
 * ones, re-runs the pipeline with the exact same seed, and evaluates both the Original Outcome
 * and the Manipulated Outcome using the student's ORIGINAL TRUTHFUL preferences as the utility ruler.
 */
@Service
public class ManipulationSandboxService {

    private final PreferencePaddingService paddingService;
    private final Phase1PairingOrchestrator phase1Orchestrator;
    private final PairAgentBuilder pairAgentBuilder;
    private final SerialDictatorshipRoomSolver sdSolver;
    private final TopTradingCyclesRoomSolver ttcSolver;

    public ManipulationSandboxService() {
        this.paddingService = new PreferencePaddingService();
        this.phase1Orchestrator = new Phase1PairingOrchestrator();
        this.pairAgentBuilder = new PairAgentBuilder();
        this.sdSolver = new SerialDictatorshipRoomSolver();
        this.ttcSolver = new TopTradingCyclesRoomSolver();
    }

    public ManipulationSandboxService(
            PreferencePaddingService paddingService,
            Phase1PairingOrchestrator phase1Orchestrator,
            PairAgentBuilder pairAgentBuilder,
            SerialDictatorshipRoomSolver sdSolver,
            TopTradingCyclesRoomSolver ttcSolver
    ) {
        this.paddingService = paddingService;
        this.phase1Orchestrator = phase1Orchestrator;
        this.pairAgentBuilder = pairAgentBuilder;
        this.sdSolver = sdSolver;
        this.ttcSolver = ttcSolver;
    }

    public record ManipulationRequest(
            String runId,
            String enrollmentNo,
            List<String> manipulatedRoommatePrefs,
            List<String> manipulatedRoomPrefs
    ) {}

    public ManipulationExperimentResult runManipulationExperiment(
            AllocationRunResponse baselineRun,
            ManipulationRequest request
    ) {
        String targetId = request.enrollmentNo();
        StudentRecord truthfulStudent = baselineRun.students().stream()
                .filter(s -> s.enrollmentNo().equals(targetId))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unknown enrollmentNo: " + targetId));

        String block = truthfulStudent.block();
        long seed = baselineRun.masterSeed();
        String mechanism = baselineRun.phase2Mechanism();

        List<StudentRecord> truthfulBlockStudents = baselineRun.students().stream()
                .filter(s -> s.block().equals(block))
                .toList();
        List<RoomRecord> blockRooms = baselineRun.rooms().stream()
                .filter(r -> r.block().equals(block))
                .toList();

        // 1. Extract Original Truthful Outcome & Truthful Utility Ruler
        Map<String, PaddedStudentPreferences> truthfulPaddedMap =
                baselineRun.paddedByBlock().getOrDefault(block, Map.of());
        PaddedStudentPreferences truthfulPadded = truthfulPaddedMap.get(targetId);
        List<String> truthfulCompletePrefs = truthfulPadded != null
                ? truthfulPadded.completePaddedPrefs()
                : List.of();
        List<String> truthfulRawPrefs = truthfulPadded != null
                ? truthfulPadded.rawListedPrefs()
                : truthfulStudent.nonBlankListedPreferences();

        FallbackComparisonReport origP1 = baselineRun.phase1ByBlock().get(block);
        String partnerBefore = origP1 != null && origP1.selectedMatching() != null
                ? origP1.selectedMatching().partnerOf(targetId)
                : "SOLO_ROOM";

        int phase1TrueRankBefore = rankInList(truthfulCompletePrefs, partnerBefore);

        List<PairAgent> origBlockPairs = baselineRun.pairAgentsByBlock().getOrDefault(block, List.of());
        PairAgent origPair = origBlockPairs.stream()
                .filter(p -> targetId.equals(p.studentA()) || targetId.equals(p.studentB()))
                .findFirst()
                .orElseThrow();

        List<String> truthfulRoomPrefs = origPair.strictRoomPreferences();
        Phase2AllocationResult origP2 = baselineRun.phase2ByBlock().get(block);
        String roomBefore = origP2 != null ? origP2.roomOf(origPair.pairId()) : "UNASSIGNED";
        int phase2TrueRoomRankBefore = rankInList(truthfulRoomPrefs, roomBefore);

        // 2. Clone cohort in memory and replace ONLY targetId's preferences
        List<String> manipRoommates = request.manipulatedRoommatePrefs() != null
                ? request.manipulatedRoommatePrefs()
                : truthfulRawPrefs;
        String mPref1 = getCleanPref(manipRoommates, 0);
        String mPref2 = getCleanPref(manipRoommates, 1);
        String mPref3 = getCleanPref(manipRoommates, 2);
        String mPref4 = getCleanPref(manipRoommates, 3);

        List<StudentRecord> clonedBlockStudents = new ArrayList<>(truthfulBlockStudents.size());
        for (StudentRecord s : truthfulBlockStudents) {
            if (s.enrollmentNo().equals(targetId)) {
                clonedBlockStudents.add(new StudentRecord(
                        s.enrollmentNo(),
                        s.name(),
                        s.fatherName(),
                        s.block(),
                        mPref1,
                        mPref2,
                        mPref3,
                        mPref4,
                        s.isReturning(),
                        s.currentRoomId(),
                        s.needsAccessible(),
                        s.priorityRank(),
                        s.preferredFloor()
                ));
            } else {
                clonedBlockStudents.add(s);
            }
        }

        // Re-run Phase 1 with exact same masterSeed
        Map<String, PaddedStudentPreferences> manipPaddedMap =
                paddingService.padBlockPreferences(clonedBlockStudents, seed);
        Map<String, List<String>> manipCompleteMatrix = new LinkedHashMap<>();
        Map<String, List<String>> manipRawMap = new LinkedHashMap<>();
        for (Map.Entry<String, PaddedStudentPreferences> e : manipPaddedMap.entrySet()) {
            manipCompleteMatrix.put(e.getKey(), e.getValue().completePaddedPrefs());
            manipRawMap.put(e.getKey(), e.getValue().rawListedPrefs());
        }

        FallbackComparisonReport manipP1 = phase1Orchestrator.orchestrateBlock(
                block, manipCompleteMatrix, manipRawMap, seed
        );
        String partnerAfter = manipP1.selectedMatching() != null
                ? manipP1.selectedMatching().partnerOf(targetId)
                : "SOLO_ROOM";

        // Evaluate partnerAfter strictly against TRUTHFUL preference list!
        int phase1TrueRankAfter = rankInList(truthfulCompletePrefs, partnerAfter);
        boolean phase1Changed = !partnerBefore.equals(partnerAfter);
        boolean phase1Improved = phase1TrueRankAfter < phase1TrueRankBefore;

        // Build Phase 2 PairAgents and apply manipulatedRoomPrefs to targetId's pair
        List<PairAgent> manipPairsRaw = pairAgentBuilder.buildPairAgents(
                clonedBlockStudents, blockRooms, manipP1.selectedMatching()
        );

        List<String> requestedRoomOrder = buildCompleteRoomOrder(
                request.manipulatedRoomPrefs(), truthfulRoomPrefs
        );

        List<PairAgent> manipPairs = new ArrayList<>(manipPairsRaw.size());
        PairAgent manipTargetPair = null;
        for (PairAgent p : manipPairsRaw) {
            if (targetId.equals(p.studentA()) || targetId.equals(p.studentB())) {
                PairAgent updated = p.withPreferences(requestedRoomOrder);
                manipPairs.add(updated);
                manipTargetPair = updated;
            } else {
                manipPairs.add(p);
            }
        }

        Phase2AllocationResult manipP2 = "SERIAL_DICTATORSHIP".equalsIgnoreCase(mechanism)
                ? sdSolver.allocate(manipPairs, blockRooms)
                : ttcSolver.allocate(manipPairs, blockRooms);

        String roomAfter = manipTargetPair != null ? manipP2.roomOf(manipTargetPair.pairId()) : "UNASSIGNED";
        // Evaluate roomAfter strictly against TRUTHFUL room preference list!
        int phase2TrueRoomRankAfter = rankInList(truthfulRoomPrefs, roomAfter);
        boolean phase2Changed = !roomBefore.equals(roomAfter);
        boolean phase2Improved = !phase1Changed && (phase2TrueRoomRankAfter < phase2TrueRoomRankBefore);

        String explanation = buildExplanation(
                targetId,
                mechanism,
                partnerBefore,
                partnerAfter,
                phase1Changed,
                phase1TrueRankBefore,
                phase1TrueRankAfter,
                phase1Improved,
                roomBefore,
                roomAfter,
                phase2Changed,
                phase2TrueRoomRankBefore,
                phase2TrueRoomRankAfter,
                phase2Improved
        );

        return new ManipulationExperimentResult(
                baselineRun.runId(),
                targetId,
                truthfulRawPrefs,
                manipPaddedMap.get(targetId).rawListedPrefs(),
                truthfulRoomPrefs,
                requestedRoomOrder,
                partnerBefore,
                partnerAfter,
                phase1Changed,
                phase1TrueRankBefore,
                phase1TrueRankAfter,
                phase1Improved,
                roomBefore,
                roomAfter,
                phase2Changed,
                phase2TrueRoomRankBefore,
                phase2TrueRoomRankAfter,
                phase2Improved,
                explanation
        );
    }

    private static String getCleanPref(List<String> list, int idx) {
        if (list == null || idx >= list.size()) return null;
        String val = list.get(idx);
        return (val == null || val.isBlank()) ? null : val.trim();
    }

    private static int rankInList(List<String> list, String item) {
        if (list == null || item == null) return Integer.MAX_VALUE;
        int idx = list.indexOf(item);
        return idx >= 0 ? idx + 1 : list.size() + 1;
    }

    private static List<String> buildCompleteRoomOrder(
            List<String> manipulatedPrefix,
            List<String> truthfulCompleteRooms
    ) {
        if (manipulatedPrefix == null || manipulatedPrefix.isEmpty()) {
            return truthfulCompleteRooms;
        }
        List<String> out = new ArrayList<>(truthfulCompleteRooms.size());
        for (String r : manipulatedPrefix) {
            if (r != null && !r.isBlank()) {
                String clean = r.trim();
                if (truthfulCompleteRooms.contains(clean) && !out.contains(clean)) {
                    out.add(clean);
                }
            }
        }
        for (String r : truthfulCompleteRooms) {
            if (!out.contains(r)) {
                out.add(r);
            }
        }
        return List.copyOf(out);
    }

    private static String buildExplanation(
            String studentId,
            String mechanism,
            String partnerBefore,
            String partnerAfter,
            boolean phase1Changed,
            int p1RankBefore,
            int p1RankAfter,
            boolean p1Improved,
            String roomBefore,
            String roomAfter,
            boolean phase2Changed,
            int p2RankBefore,
            int p2RankAfter,
            boolean p2Improved
    ) {
        StringBuilder sb = new StringBuilder();
        if (!phase1Changed) {
            sb.append(String.format(
                    "Phase 1 Pairing unchanged: %s remained paired with %s (True Rank #%d). ",
                    studentId, partnerBefore, p1RankBefore
            ));
            if (!phase2Changed) {
                sb.append(String.format(
                        "Phase 2 Room Allocation (%s) is strategy-proof for composite pair agents: misreporting room preferences failed to improve %s's room, keeping %s (True Room Rank #%d).",
                        mechanism, studentId, roomBefore, p2RankBefore
                ));
            } else {
                sb.append(String.format(
                        "Phase 2 Room Allocation (%s) changed room from %s (True Room Rank #%d) to %s (True Room Rank #%d). Because %s is strategy-proof under strict preferences, misreporting yielded a strictly worse room under %s's true preferences (phase2Improved=%s).",
                        mechanism, roomBefore, p2RankBefore, roomAfter, p2RankAfter, mechanism, studentId, p2Improved
                ));
            }
        } else {
            sb.append(String.format(
                    "Phase 1 Pairing changed from %s (True Rank #%d) to %s (True Rank #%d, phase1Improved=%s). "
                            + "CLAIMS POLICY NOTE: While Phase 2 (%s) is strictly strategy-proof treating each paired roommate group as a composite agent, Phase 1 non-bipartite roommate matching (Irving / Minimum-Blocking-Pair Fallback) is known in matching theory (Gale & Sotomayor 1985; Roth 1982) not to be strategy-proof.",
                    partnerBefore, p1RankBefore, partnerAfter, p1RankAfter, p1Improved, mechanism
            ));
        }
        return sb.toString();
    }
}
