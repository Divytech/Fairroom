package com.fairroom.engine.sprint5;

import java.util.List;

/**
 * Output of the Interactive Manipulation Sandbox experiment.
 * Grades both the Original (Truthful) Outcome and the Manipulated Outcome strictly against
 * the student's ORIGINAL TRUTHFUL preferences as the utility ruler.
 */
public record ManipulationExperimentResult(
        String runId,
        String enrollmentNo,
        List<String> truthfulRoommatePrefs,
        List<String> manipulatedRoommatePrefs,
        List<String> truthfulRoomPrefs,
        List<String> manipulatedRoomPrefs,
        String phase1PartnerBefore,
        String phase1PartnerAfter,
        boolean phase1Changed,
        int phase1TrueRankBefore,
        int phase1TrueRankAfter,
        boolean phase1Improved,
        String phase2RoomBefore,
        String phase2RoomAfter,
        boolean phase2Changed,
        int phase2TrueRoomRankBefore,
        int phase2TrueRoomRankAfter,
        boolean phase2Improved,
        String explanation
) {
}
