package com.fairroom.controller;

import com.fairroom.engine.ingestion.CsvValidationService;
import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.ingestion.PreferencePaddingService;
import com.fairroom.engine.ingestion.SyntheticCohortGenerator;
import com.fairroom.engine.ingestion.ValidationReport;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase1.Matching;
import com.fairroom.engine.phase2.Phase2AllocationResult;
import com.fairroom.engine.phase2.RoomAssignment;
import com.fairroom.engine.sprint5.AllocationRunResponse;
import com.fairroom.engine.sprint5.BenchmarkComparisonService;
import com.fairroom.engine.sprint5.ManipulationExperimentResult;
import com.fairroom.engine.sprint5.ManipulationSandboxService;
import com.fairroom.engine.sprint5.StudentDecisionTrace;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Sprint 5 REST Controller exposing Cohort Upload, Seeded Synthetic Generation,
 * Two-Phase Allocation + Baseline Benchmark Execution, Per-Student Decision Trace Lookup,
 * and Live Manipulation Sandbox Experiments.
 */
@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class FairRoomController {

    private final CsvValidationService validationService;
    private final SyntheticCohortGenerator cohortGenerator;
    private final BenchmarkComparisonService benchmarkService;
    private final ManipulationSandboxService sandboxService;
    private final JdbcTemplate jdbcTemplate;

    private final AtomicLong runSequence = new AtomicLong(1);
    private final Map<String, AllocationRunResponse> runsById = new ConcurrentHashMap<>();
    private volatile List<StudentRecord> activeStudents = List.of();
    private volatile List<RoomRecord> activeRooms = List.of();
    private volatile long activeSeed = 20261105L;

    public FairRoomController(
            CsvValidationService validationService,
            SyntheticCohortGenerator cohortGenerator,
            BenchmarkComparisonService benchmarkService,
            ManipulationSandboxService sandboxService,
            JdbcTemplate jdbcTemplate
    ) {
        this.validationService = validationService;
        this.cohortGenerator = cohortGenerator;
        this.benchmarkService = benchmarkService;
        this.sandboxService = sandboxService;
        this.jdbcTemplate = jdbcTemplate;
    }

    public record CohortUploadRequest(String studentsCsv, String roomsCsv) {}

    public record GenerateSyntheticRequest(Long seed, Integer numStudents, List<String> blocks) {}

    public record AllocationRunRequest(
            Long seed,
            String phase2Mechanism,
            String studentsCsv,
            String roomsCsv
    ) {}

    @PostMapping("/cohort/upload")
    public ValidationReport uploadCohort(@RequestBody CohortUploadRequest request) {
        ValidationReport report = validationService.validateStudentsCsv(request.studentsCsv());
        List<RoomRecord> rooms = validationService.parseRoomsCsv(request.roomsCsv());
        this.activeStudents = report.sanitizedStudents();
        this.activeRooms = rooms;
        persistCohortToDb(this.activeStudents, this.activeRooms);
        return report;
    }

    @PostMapping("/cohort/generate-synthetic")
    public SyntheticCohortGenerator.GeneratedCohort generateSynthetic(
            @RequestBody(required = false) GenerateSyntheticRequest request
    ) {
        long seed = (request != null && request.seed() != null) ? request.seed() : 20261105L;
        int count = (request != null && request.numStudents() != null && request.numStudents() > 0)
                ? request.numStudents()
                : 20;
        List<String> blocks = (request != null && request.blocks() != null && !request.blocks().isEmpty())
                ? request.blocks()
                : List.of("Block-A", "Block-B");

        SyntheticCohortGenerator.GeneratedCohort cohort = cohortGenerator.generateCohort(seed, count, blocks);
        this.activeStudents = cohort.students();
        this.activeRooms = cohort.rooms();
        this.activeSeed = seed;
        persistCohortToDb(this.activeStudents, this.activeRooms);
        return cohort;
    }

    @PostMapping("/allocation/run")
    public AllocationRunResponse runAllocation(
            @RequestBody(required = false) AllocationRunRequest request
    ) {
        long seed = (request != null && request.seed() != null) ? request.seed() : this.activeSeed;
        String mechanism = (request != null && request.phase2Mechanism() != null)
                ? request.phase2Mechanism()
                : "TOP_TRADING_CYCLES";

        List<StudentRecord> studentsToRun = this.activeStudents;
        List<RoomRecord> roomsToRun = this.activeRooms;

        if (request != null && request.studentsCsv() != null && !request.studentsCsv().isBlank()) {
            ValidationReport rep = validationService.validateStudentsCsv(request.studentsCsv());
            studentsToRun = rep.sanitizedStudents();
        }
        if (request != null && request.roomsCsv() != null && !request.roomsCsv().isBlank()) {
            roomsToRun = validationService.parseRoomsCsv(request.roomsCsv());
        }

        if (studentsToRun.isEmpty()) {
            SyntheticCohortGenerator.GeneratedCohort fallback =
                    cohortGenerator.generateCohort(seed, 12, List.of("Block-A", "Block-B"));
            studentsToRun = fallback.students();
            roomsToRun = fallback.rooms();
        }

        this.activeStudents = studentsToRun;
        this.activeRooms = roomsToRun;
        this.activeSeed = seed;

        String runId = String.valueOf(runSequence.getAndIncrement());
        AllocationRunResponse response = benchmarkService.runFullPipelineAndBenchmarks(
                runId, studentsToRun, roomsToRun, seed, mechanism
        );

        runsById.put(runId, response);
        persistAllocationRunToDb(response);
        return response;
    }

    @GetMapping("/allocation/{runId}/trace/{enrollmentNo}")
    public StudentDecisionTrace getStudentDecisionTrace(
            @PathVariable String runId,
            @PathVariable String enrollmentNo
    ) {
        AllocationRunResponse run = runsById.get(runId);
        if (run == null && !runsById.isEmpty()) {
            run = runsById.values().iterator().next();
        }
        if (run == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Allocation run not found: " + runId);
        }
        StudentDecisionTrace trace = run.decisionTraces().get(enrollmentNo);
        if (trace == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Student not found in run " + runId + ": " + enrollmentNo);
        }
        return trace;
    }

    @PostMapping("/sandbox/manipulate")
    public ManipulationExperimentResult manipulate(
            @RequestBody ManipulationSandboxService.ManipulationRequest request
    ) {
        String runId = request.runId() != null ? request.runId() : "1";
        AllocationRunResponse baselineRun = runsById.get(runId);
        if (baselineRun == null && !runsById.isEmpty()) {
            baselineRun = runsById.values().iterator().next();
        }
        if (baselineRun == null) {
            baselineRun = runAllocation(new AllocationRunRequest(this.activeSeed, "TOP_TRADING_CYCLES", null, null));
        }
        return sandboxService.runManipulationExperiment(baselineRun, request);
    }

    private void persistCohortToDb(List<StudentRecord> students, List<RoomRecord> rooms) {
        try {
            jdbcTemplate.update("DELETE FROM room_assignments");
            jdbcTemplate.update("DELETE FROM roommate_matches");
            jdbcTemplate.update("DELETE FROM decision_traces");
            jdbcTemplate.update("DELETE FROM rooms");
            jdbcTemplate.update("DELETE FROM students");

            for (StudentRecord s : students) {
                jdbcTemplate.update(
                        "INSERT INTO students (enrollment_no, name, father_name, block, pref1, pref2, pref3, pref4, is_returning, current_room_id, needs_accessible, priority_rank, preferred_floor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        s.enrollmentNo(), s.name(), s.fatherName(), s.block(),
                        s.pref1(), s.pref2(), s.pref3(), s.pref4(),
                        s.isReturning(), s.currentRoomId(), s.needsAccessible(),
                        s.priorityRank(), s.preferredFloor()
                );
            }
            for (RoomRecord r : rooms) {
                jdbcTemplate.update(
                        "INSERT INTO rooms (room_id, block, floor, capacity, accessible) VALUES (?, ?, ?, ?, ?)",
                        r.roomId(), r.block(), r.floor(), r.capacity(), r.accessible()
                );
            }
        } catch (Exception ignored) {
            // Best-effort relational persistence if DB connection is unavailable outside test/prod
        }
    }

    private void persistAllocationRunToDb(AllocationRunResponse run) {
        try {
            persistCohortToDb(run.students(), run.rooms());

            jdbcTemplate.update(
                    "INSERT INTO allocation_runs (run_id, master_seed, phase1_algorithm, phase2_mechanism, total_students, blocking_pairs_count, unlisted_Match_count) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    run.runId(),
                    run.masterSeed(),
                    "IRVING_WITH_FALLBACK",
                    run.phase2Mechanism(),
                    run.fairRoomMetrics().totalStudents(),
                    run.fairRoomMetrics().blockingPairsOnCompleteLists(),
                    run.fairRoomMetrics().matchedToUnlistedPartnerCount()
            );

            for (Map.Entry<String, FallbackComparisonReport> e : run.phase1ByBlock().entrySet()) {
                String block = e.getKey();
                FallbackComparisonReport rep = e.getValue();
                Matching m = rep.selectedMatching();
                Map<String, PaddedStudentPreferences> blockPad = run.paddedByBlock().getOrDefault(block, Map.of());
                if (m == null) continue;

                for (Map.Entry<String, String> p : m.partnerMap().entrySet()) {
                    String a = p.getKey();
                    String b = p.getValue();
                    if (a.compareTo(b) > 0 || a.startsWith(PreferencePaddingService.SOLO_SENTINEL_PREFIX)) continue;

                    PaddedStudentPreferences padA = blockPad.get(a);
                    PaddedStudentPreferences padB = blockPad.get(b);
                    boolean listedA = padA != null && padA.isListedPreference(b);
                    boolean listedB = padB != null && padB.isListedPreference(a);
                    Integer rankA = listedA ? padA.listedPreferenceRank(b) : null;
                    Integer rankB = listedB ? padB.listedPreferenceRank(a) : null;

                    jdbcTemplate.update(
                            "INSERT INTO roommate_matches (run_id, block, student_a, student_b, a_rank_of_b, b_rank_of_a, is_listed_for_a, is_listed_for_b, solver_used) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                            run.runId(), block, a, b, rankA, rankB, listedA, listedB, rep.selectedSolver()
                    );
                }
            }

            for (Map.Entry<String, Phase2AllocationResult> e : run.phase2ByBlock().entrySet()) {
                String block = e.getKey();
                Phase2AllocationResult p2 = e.getValue();
                for (RoomAssignment ra : p2.assignments()) {
                    jdbcTemplate.update(
                            "INSERT INTO room_assignments (run_id, block, room_id, student_a, student_b, mechanism, reserved_accessible) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            run.runId(), block, ra.roomId(), ra.studentA(), ra.studentB(), p2.mechanism(), ra.pairNeedsAccessible()
                    );
                }
            }

            for (StudentDecisionTrace t : run.decisionTraces().values()) {
                jdbcTemplate.update(
                        "INSERT INTO decision_traces (run_id, enrollment_no, phase, step_order, explanation) VALUES (?, ?, ?, ?, ?)",
                        run.runId(), t.enrollmentNo(), "PHASE_1", 1, t.phase1Explanation()
                );
                jdbcTemplate.update(
                        "INSERT INTO decision_traces (run_id, enrollment_no, phase, step_order, explanation) VALUES (?, ?, ?, ?, ?)",
                        run.runId(), t.enrollmentNo(), "PHASE_2", 2, t.phase2Explanation()
                );
            }
        } catch (Exception ignored) {
            // Best-effort relational persistence
        }
    }
}
