package com.fairroom.engine.phase2;

import com.fairroom.engine.model.RoomRecord;
import com.google.ortools.Loader;
import com.google.ortools.sat.BoolVar;
import com.google.ortools.sat.CpModel;
import com.google.ortools.sat.CpSolver;
import com.google.ortools.sat.CpSolverStatus;
import com.google.ortools.sat.LinearExpr;
import com.google.ortools.sat.LinearExprBuilder;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * CP-SAT Utilitarian Welfare Benchmark for Phase 2 Room Allocation.
 *
 * Formulates a bipartite assignment model in Google OR-Tools CP-SAT:
 * - Binary variables y_{p,r} in {0, 1} assigning pair p to room r.
 * - Each pair gets 1 room: sum_r y_{p,r} == 1.
 * - Each room holds at most 1 pair: sum_p y_{p,r} <= 1.
 * - Accessibility reservation constraint when accessible rooms exist.
 * - Objective: Minimize total (average) assigned room rank sum_{p,r} rank(p, r) * y_{p,r}.
 *
 * Used to quantify the "Cost of Strategy-Proofness" relative to SD and TTC, and to show that
 * while CP-SAT minimizes utilitarian rank sum, pairs can manipulate it by exaggerating preferences.
 */
@Service
public class CpSatRoomWelfareBenchmark {

    static {
        try {
            Loader.loadNativeLibraries();
        } catch (Throwable t) {
            // Handled gracefully if native libraries are loaded later
        }
    }

    private final AccessibilityReservationPolicy reservationPolicy;

    public CpSatRoomWelfareBenchmark() {
        this.reservationPolicy = new AccessibilityReservationPolicy();
    }

    public CpSatRoomWelfareBenchmark(AccessibilityReservationPolicy reservationPolicy) {
        this.reservationPolicy = reservationPolicy;
    }

    public record WelfareBenchmarkComparison(
            Phase2AllocationResult sdResult,
            Phase2AllocationResult ttcResult,
            Phase2AllocationResult cpSatResult,
            double costOfStrategyProofnessSdPct,
            double costOfStrategyProofnessTtcPct
    ) {}

    public Phase2AllocationResult allocateUtilitarianOptimal(List<PairAgent> pairs, List<RoomRecord> rooms) {
        List<PairAgent> orderedPairs = reservationPolicy.orderByAccessibilityAndPriority(pairs);
        int m = orderedPairs.size();
        int rCount = rooms.size();

        long accessibleRoomsCount = rooms.stream().filter(RoomRecord::accessible).count();
        long accessiblePairsCount = orderedPairs.stream().filter(PairAgent::needsAccessible).count();
        boolean enforceAccessibleReservation = accessibleRoomsCount >= accessiblePairsCount;

        CpModel model = new CpModel();
        BoolVar[][] y = new BoolVar[m][rCount];
        for (int p = 0; p < m; p++) {
            for (int r = 0; r < rCount; r++) {
                y[p][r] = model.newBoolVar("y_" + p + "_" + r);
            }
        }

        // Each pair gets 1 room: sum_r y_{p,r} == 1
        for (int p = 0; p < m; p++) {
            LinearExprBuilder pairSum = LinearExpr.newBuilder();
            PairAgent pair = orderedPairs.get(p);
            for (int r = 0; r < rCount; r++) {
                RoomRecord room = rooms.get(r);
                if (pair.needsAccessible() && enforceAccessibleReservation && !room.accessible()) {
                    model.addEquality(y[p][r], 0);
                } else {
                    pairSum.add(y[p][r]);
                }
            }
            model.addEquality(pairSum, 1);
        }

        // Each room holds at most 1 pair: sum_p y_{p,r} <= 1
        for (int r = 0; r < rCount; r++) {
            LinearExprBuilder roomSum = LinearExpr.newBuilder();
            for (int p = 0; p < m; p++) {
                roomSum.add(y[p][r]);
            }
            model.addLessOrEqual(roomSum, 1);
        }

        // Objective: Minimize sum_{p,r} rank(p, r) * y_{p,r} (with deterministic tie-breaking)
        LinearExprBuilder objective = LinearExpr.newBuilder();
        for (int p = 0; p < m; p++) {
            PairAgent pair = orderedPairs.get(p);
            for (int r = 0; r < rCount; r++) {
                RoomRecord room = rooms.get(r);
                int rnk = pair.rankOfRoom(room.roomId());
                long cost = rnk * 1000L + (p + 1L) * rnk;
                objective.addTerm(y[p][r], cost);
            }
        }
        model.minimize(objective);

        CpSolver solver = new CpSolver();
        solver.getParameters().setMaxTimeInSeconds(5.0);
        solver.getParameters().setNumSearchWorkers(1);

        CpSolverStatus status = solver.solve(model);

        List<RoomAssignment> assignments = new ArrayList<>(m);
        List<String> traceLog = new ArrayList<>();

        if (status == CpSolverStatus.OPTIMAL || status == CpSolverStatus.FEASIBLE) {
            for (int p = 0; p < m; p++) {
                PairAgent pair = orderedPairs.get(p);
                for (int r = 0; r < rCount; r++) {
                    if (solver.booleanValue(y[p][r])) {
                        RoomRecord room = rooms.get(r);
                        int assignedRank = pair.rankOfRoom(room.roomId());
                        assignments.add(new RoomAssignment(
                                pair.pairId(),
                                pair.studentA(),
                                pair.studentB(),
                                room.roomId(),
                                assignedRank,
                                room.accessible(),
                                pair.needsAccessible(),
                                1,
                                List.of(),
                                null
                        ));
                        traceLog.add("CP-SAT Welfare Benchmark: Assigned Pair " + pair.pairId()
                                + " to " + room.roomId() + " (preference #" + assignedRank + ").");
                        break;
                    }
                }
            }
        }

        return Phase2AllocationResult.summarize("CPSAT_WELFARE_BENCHMARK", assignments, traceLog);
    }

    public WelfareBenchmarkComparison compareMechanisms(
            List<PairAgent> pairs,
            List<RoomRecord> rooms,
            SerialDictatorshipRoomSolver sdSolver,
            TopTradingCyclesRoomSolver ttcSolver
    ) {
        Phase2AllocationResult sdResult = sdSolver.allocate(pairs, rooms);
        Phase2AllocationResult ttcResult = ttcSolver.allocate(pairs, rooms);
        Phase2AllocationResult cpSatResult = allocateUtilitarianOptimal(pairs, rooms);

        double baseAvg = Math.max(1.0, cpSatResult.avgRoomRank());
        double costSd = Math.max(0.0, Math.round(((sdResult.avgRoomRank() - baseAvg) / baseAvg) * 1000.0) / 10.0);
        double costTtc = Math.max(0.0, Math.round(((ttcResult.avgRoomRank() - baseAvg) / baseAvg) * 1000.0) / 10.0);

        return new WelfareBenchmarkComparison(sdResult, ttcResult, cpSatResult, costSd, costTtc);
    }
}
