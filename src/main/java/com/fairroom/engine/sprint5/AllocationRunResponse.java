package com.fairroom.engine.sprint5;

import com.fairroom.engine.ingestion.PaddedStudentPreferences;
import com.fairroom.engine.model.RoomRecord;
import com.fairroom.engine.model.StudentRecord;
import com.fairroom.engine.phase1.FallbackComparisonReport;
import com.fairroom.engine.phase2.CpSatRoomWelfareBenchmark;
import com.fairroom.engine.phase2.PairAgent;
import com.fairroom.engine.phase2.Phase2AllocationResult;

import java.util.List;
import java.util.Map;

/**
 * Complete response payload returned by POST /api/allocation/run and BenchmarkComparisonService.
 */
public record AllocationRunResponse(
        String runId,
        long masterSeed,
        String phase2Mechanism,
        List<StudentRecord> students,
        List<RoomRecord> rooms,
        Map<String, Map<String, PaddedStudentPreferences>> paddedByBlock,
        Map<String, FallbackComparisonReport> phase1ByBlock,
        Map<String, List<PairAgent>> pairAgentsByBlock,
        Map<String, Phase2AllocationResult> phase2ByBlock,
        Map<String, CpSatRoomWelfareBenchmark.WelfareBenchmarkComparison> welfareBenchmarkByBlock,
        CohortFairnessMetrics randomBaselineMetrics,
        CohortFairnessMetrics fcfsGreedyBaselineMetrics,
        CohortFairnessMetrics fairRoomMetrics,
        List<CohortFairnessMetrics> benchmarkComparisonTable,
        Map<String, StudentDecisionTrace> decisionTraces
) {
}
