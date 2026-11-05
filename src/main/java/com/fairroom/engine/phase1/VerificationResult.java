package com.fairroom.engine.phase1;

import java.util.List;

/**
 * Output of BlockingPairVerifier for a proposed matching M.
 */
public record VerificationResult(
        boolean isStable,
        int blockingPairCount,
        List<BlockingPair> blockingPairs
) {
}
