package com.fairroom.engine.sprint5;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase1.IrvingRoommatesSolver;
import com.fairroom.engine.phase1.Matching;
import com.fairroom.engine.phase1.Phase1PairingOrchestrator;
import com.fairroom.engine.phase2.CpSatRoomWelfareBenchmark;
import com.fairroom.engine.phase2.PairAgent;
import com.fairroom.engine.phase2.PairAgentBuilder;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.RoomAssignment;
import com.fairroom.engine.phase2.SerialDictatorshipRoomSolver;
import com.fairroom.engine.phase2.TopTradingCyclesRoomSolver;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Baseline Benchmark Suite & Full Pipeline Runner.
 *
 * Runs the exact same cohort through three pipelines:
 * 1. RANDOM_BASELINE: Seeded random roommate pairing within block + random valid room assignment.
 * 2. FCFS_GREEDY_BASELINE: First-Come-First-Served by CSV/enrollment order (greedily pairs student i
 *    with their first available listed preference, else next free student, and assigns rooms top-down).
 * 3. FAIRROOM_ENGINE: Irving + CP-SAT/SA Fallback + SD/TTC Room Allocation.
 * Plus the Phase-2 Welfare vs. Strategy-Proofness comparison (SD vs. TTC vs. CP-SAT Utilitarian).
 */
@Service
public class BenchmarkComparisonService {

    private final PreferencePaddingService paddingService;
    private final IrvingRoommatesSolver irvingSolver;
    private final Phase1PairingOrchestrator phase1Orchestrator;
    private final PairAgentBuilder pairAgentBuilder;
    private final SerialDictatorshipRoomSolver sdSolver;
    private final TopTradingCyclesRoomSolver ttcSolver;
    private final CpSatRoomWelfareBenchmark welfareBenchmark;
    private final FairnessMetricsService fairnessMetricsService;
    private final DecisionTraceService decisionTraceService;

    public BenchmarkComparisonService() {
        this.paddingService = new PreferencePaddingService();
        this.irvingSolver = new IrvingRoommatesSolver();
        this.phase1Orchestrator = new Phase1PairingOrchestrator();
        this.pairAgentBuilder = new PairAgentBuilder();
        this.sdSolver = new SerialDictatorshipRoomSolver();
        this.ttcSolver = new TopTradingCyclesRoomSolver();
        this.welfareBenchmark = new CpSatRoomWelfareBenchmark();
        this.fairnessMetricsService = new FairnessMetricsService();
        this.decisionTraceService = new DecisionTraceService();
    }

    public BenchmarkComparisonService(
            PreferencePaddingService paddingService,
            IrvingRoommatesSolver irvingSolver,
            Phase1PairingOrchestrator phase1Orchestrator,
            PairAgentBuilder pairAgentBuilder,
            SerialDictatorshipRoomSolver sdSolver,
            TopTradingCyclesRoomSolver ttcSolver,
            CpSatRoomWelfareBenchmark welfareBenchmark,
            FairnessMetricsService fairnessMetricsService,
            DecisionTraceService decisionTraceService
    ) {
        this.paddingService = paddingService;
        this.irvingSolver = irvingSolver;
        this.phase1Orchestrator = phase1Orchestrator;
        this.pairAgentBuilder = pairAgentBuilder;
        this.sdSolver = sdSolver;
        this.ttcSolver = ttcSolver;
        this.welfareBenchmark = welfareBenchmark;
        this.fairnessMetricsService = fairnessMetricsService;
        this.decisionTraceService = decisionTraceService;
    }

    public AllocationRunResponse runFullPipelineAndBenchmarks(
            String runId,
            List<StudentRecord> students,
            List<RoomRecord> rooms,
            long masterSeed,
            String phase2Mechanism
    ) {
        String effectivePhase2 = (phase2Mechanism != null && phase2Mechanism.equalsIgnoreCase("SERIAL_DICTATORSHIP"))
                ? "SERIAL_DICTATORSHIP"
                : "TOP_TRADING_CYCLES";

        Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock =
                paddingService.padCohortByBlock(students, masterSeed);

        Map<String, List<StudentRecord>> studentsByBlock = students.stream()
                .collect(Collectors.groupingBy(StudentRecord::block, LinkedHashMap::new, Collectors.toList()));
        Map<String, List<RoomRecord>> roomsByBlock = rooms.stream()
                .collect(Collectors.groupingBy(RoomRecord::block, LinkedHashMap::new, Collectors.toList()));

        // 1. Run FAIRROOM_ENGINE across all blocks
        Map<String, IrvingRoommatesSolver.IrvingResult> irvingByBlock = new LinkedHashMap<>();
        Map<String, FallbackComparisonReport> phase1ByBlock = new LinkedHashMap<>();
        Map<String, Matching> fairRoomMatchingByBlock = new LinkedHashMap<>();
        Map<String, List<PairAgent>> pairAgentsByBlock = new LinkedHashMap<>();
        Map<String, Phase2AllocationResult> phase2ByBlock = new LinkedHashMap<>();
        Map<String, CpSatRoomWelfareBenchmark.WelfareBenchmarkComparison> welfareByBlock = new LinkedHashMap<>();

        // 2. Run RANDOM_BASELINE across all blocks
        Map<String, Matching> randomMatchingByBlock = new LinkedHashMap<>();
        Map<String, Phase2AllocationResult> randomPhase2ByBlock = new LinkedHashMap<>();

        // 3. Run FCFS_GREEDY_BASELINE across all blocks
        Map<String, Matching> fcfsMatchingByBlock = new LinkedHashMap<>();
        Map<String, Phase2AllocationResult> fcfsPhase2ByBlock = new LinkedHashMap<>();

        for (Map.Entry<String, Map<String, PaddedStudentPreferences>> entry : paddedByBlock.entrySet()) {
            String block = entry.getKey();
            Map<String, PaddedStudentPreferences> blockPadded = entry.getValue();
            List<StudentRecord> blockStudents = studentsByBlock.getOrDefault(block, List.of());
            List<RoomRecord> blockRooms = ensureRoomsForBlock(block, blockStudents.size(), roomsByBlock.getOrDefault(block, List.of()));

            Map<String, List<String>> completeMatrix = new LinkedHashMap<>();
            Map<String, List<String>> rawListedMap = new LinkedHashMap<>();
            for (Map.Entry<String, PaddedStudentPreferences> pEntry : blockPadded.entrySet()) {
                completeMatrix.put(pEntry.getKey(), pEntry.getValue().completePaddedPrefs());
                rawListedMap.put(pEntry.getKey(), pEntry.getValue().rawListedPrefs());
            }

            // FairRoom Phase 1
            IrvingRoommatesSolver.IrvingResult irvingRes = irvingSolver.solve(completeMatrix);
            FallbackComparisonReport p1Report = phase1Orchestrator.orchestrateBlock(
                    block, completeMatrix, rawListedMap, masterSeed
            );
            irvingByBlock.put(block, irvingRes);
            phase1ByBlock.put(block, p1Report);
            fairRoomMatchingByBlock.put(block, p1Report.selectedMatching());

            // FairRoom Phase 2 + Welfare Benchmark
            List<PairAgent> pairs = pairAgentBuilder.buildPairAgents(blockStudents, blockRooms, p1Report.selectedMatching());
            pairAgentsByBlock.put(block, pairs);

            CpSatRoomWelfareBenchmark.WelfareBenchmarkComparison welfareComp =
                    welfareBenchmark.compareMechanisms(pairs, blockRooms, sdSolver, ttcSolver);
            welfareByBlock.put(block, welfareComp);

            Phase2AllocationResult p2Selected = "SERIAL_DICTATORSHIP".equals(effectivePhase2)
                    ? welfareComp.sdResult()
                    : welfareComp.ttcResult();
            phase2ByBlock.put(block, p2Selected);

            // Baseline 1: RANDOM_BASELINE
            Matching randomMatching = buildRandomMatching(blockPadded, masterSeed ^ block.hashCode());
            randomMatchingByBlock.put(block, randomMatching);
            List<PairAgent> randomPairs = pairAgentBuilder.buildPairAgents(blockStudents, blockRooms, randomMatching);
            randomPhase2ByBlock.put(block, allocateRandomRooms(randomPairs, blockRooms, (masterSeed + 997) ^ block.hashCode()));

            // Baseline 2: FCFS_GREEDY_BASELINE
            Matching fcfsMatching = buildFcfsGreedyMatching(blockStudents, blockPadded);
            fcfsMatchingByBlock.put(block, fcfsMatching);
            List<PairAgent> fcfsPairs = pairAgentBuilder.buildPairAgents(blockStudents, blockRooms, fcfsMatching);
            fcfsPhase2ByBlock.put(block, allocateFcfsTopDownRooms(fcfsPairs, blockRooms));
        }

        CohortFairnessMetrics randomMetrics = fairnessMetricsService.evaluateCohort(
                "RANDOM_BASELINE", students, paddedByBlock, randomMatchingByBlock, randomPhase2ByBlock
        );
        CohortFairnessMetrics fcfsMetrics = fairnessMetricsService.evaluateCohort(
                "FCFS_GREEDY_BASELINE", students, paddedByBlock, fcfsMatchingByBlock, fcfsPhase2ByBlock
        );
        CohortFairnessMetrics fairRoomMetrics = fairnessMetricsService.evaluateCohort(
                "FAIRROOM_ENGINE", students, paddedByBlock, fairRoomMatchingByBlock, phase2ByBlock
        );

        Map<String, StudentDecisionTrace> decisionTraces = decisionTraceService.generateCohortTraces(
                students, rooms, paddedByBlock, irvingByBlock, phase1ByBlock, pairAgentsByBlock, phase2ByBlock
        );

        return new AllocationRunResponse(
                runId,
                masterSeed,
                effectivePhase2,
                Collections.unmodifiableList(students),
                Collections.unmodifiableList(rooms),
                paddedByBlock,
                Collections.unmodifiableMap(phase1ByBlock),
                Collections.unmodifiableMap(pairAgentsByBlock),
                Collections.unmodifiableMap(phase2ByBlock),
                Collections.unmodifiableMap(welfareByBlock),
                randomMetrics,
                fcfsMetrics,
                fairRoomMetrics,
                List.of(randomMetrics, fcfsMetrics, fairRoomMetrics),
                decisionTraces
        );
    }

    public Matching buildRandomMatching(Map<String, PaddedStudentPreferences> blockPadded, long seed) {
        List<String> participants = new ArrayList<>(blockPadded.keySet());
        Collections.sort(participants);
        Collections.shuffle(participants, new Random(seed));

        Map<String, String> partnerMap = new LinkedHashMap<>();
        for (int i = 0; i + 1 < participants.size(); i += 2) {
            String u = participants.get(i);
            String v = participants.get(i + 1);
            partnerMap.put(u, v);
            partnerMap.put(v, u);
        }
        return new Matching(partnerMap);
    }

    public Matching buildFcfsGreedyMatching(
            List<StudentRecord> blockStudentsInCsvOrder,
            Map<String, PaddedStudentPreferences> blockPadded
    ) {
        List<String> orderedIds = new ArrayList<>();
        for (StudentRecord s : blockStudentsInCsvOrder) {
            orderedIds.add(s.enrollmentNo());
        }
        for (String k : blockPadded.keySet()) {
            if (!orderedIds.contains(k)) {
                orderedIds.add(k); // Includes SOLO_DUMMY_<block> at the end if odd block
            }
        }

        Set<String> matched = new HashSet<>();
        Map<String, String> partnerMap = new LinkedHashMap<>();

        for (String u : orderedIds) {
            if (matched.contains(u)) continue;
            PaddedStudentPreferences uPad = blockPadded.get(u);
            List<String> rawListed = uPad != null ? uPad.rawListedPrefs() : List.of();

            String chosenPartner = null;
            // First try first available listed preference
            for (String prefId : rawListed) {
                if (!matched.contains(prefId) && !prefId.equals(u) && blockPadded.containsKey(prefId)) {
                    chosenPartner = prefId;
                    break;
                }
            }
            // Else pair with next free participant in CSV/enrollment order
            if (chosenPartner == null) {
                for (String candidate : orderedIds) {
                    if (!matched.contains(candidate) && !candidate.equals(u)) {
                        chosenPartner = candidate;
                        break;
                    }
                }
            }

            if (chosenPartner != null) {
                matched.add(u);
                matched.add(chosenPartner);
                partnerMap.put(u, chosenPartner);
                partnerMap.put(chosenPartner, u);
            }
        }

        return new Matching(partnerMap);
    }

    private Phase2AllocationResult allocateRandomRooms(
            List<PairAgent> pairs,
            List<RoomRecord> rooms,
            long seed
    ) {
        List<RoomRecord> shuffledRooms = new ArrayList<>(rooms);
        Collections.shuffle(shuffledRooms, new Random(seed));

        List<RoomAssignment> assignments = new ArrayList<>(pairs.size());
        List<String> trace = new ArrayList<>();

        for (int i = 0; i < pairs.size() && i < shuffledRooms.size(); i++) {
            PairAgent p = pairs.get(i);
            RoomRecord r = shuffledRooms.get(i);
            int rank = p.rankOfRoom(r.roomId());
            assignments.add(new RoomAssignment(
                    p.pairId(), p.studentA(), p.studentB(), r.roomId(), rank,
                    r.accessible(), p.needsAccessible(), i + 1, List.of(), null
            ));
            trace.add("RANDOM Round " + (i + 1) + ": Pair " + p.pairId() + " randomly assigned " + r.roomId() + " (rank #" + rank + ").");
        }
        return Phase2AllocationResult.summarize("RANDOM_BASELINE", assignments, trace);
    }

    private Phase2AllocationResult allocateFcfsTopDownRooms(
            List<PairAgent> pairs,
            List<RoomRecord> rooms
    ) {
        List<RoomAssignment> assignments = new ArrayList<>(pairs.size());
        List<String> trace = new ArrayList<>();

        for (int i = 0; i < pairs.size() && i < rooms.size(); i++) {
            PairAgent p = pairs.get(i);
            RoomRecord r = rooms.get(i);
            int rank = p.rankOfRoom(r.roomId());
            assignments.add(new RoomAssignment(
                    p.pairId(), p.studentA(), p.studentB(), r.roomId(), rank,
                    r.accessible(), p.needsAccessible(), i + 1, List.of(), null
            ));
            trace.add("FCFS Round " + (i + 1) + ": Pair " + p.pairId() + " assigned top-down room " + r.roomId() + " (rank #" + rank + ").");
        }
        return Phase2AllocationResult.summarize("FCFS_GREEDY_BASELINE", assignments, trace);
    }

    private static List<RoomRecord> ensureRoomsForBlock(
            String block,
            int studentCount,
            List<RoomRecord> existingRooms
    ) {
        int neededRooms = (studentCount + 1) / 2;
        if (existingRooms.size() >= neededRooms) {
            return existingRooms;
        }
        List<RoomRecord> augmented = new ArrayList<>(existingRooms);
        String prefix = block.replace("Block-", "");
        for (int i = existingRooms.size() + 1; i <= neededRooms + 1; i++) {
            int floor = ((i - 1) / 4) + 1;
            augmented.add(new RoomRecord(
                    String.format("%s-%d%02d", prefix, floor, i),
                    block,
                    floor,
                    2,
                    floor == 1 && i == 1
            ));
        }
        return augmented;
    }
}
