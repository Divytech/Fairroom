package com.fairroom.engine.ingestion;

/**
 * Enumeration of CSV validation errors detected before running any solver.
 * Note: One-sided preferences (A lists B, B does not list A) are explicitly NOT an error.
 */
public enum ValidationErrorType {
    EMPTY_ROW,
    DUPLICATE_ENROLLMENT_NO,
    SELF_SELECTION,
    DUPLICATE_PREFERENCE_IN_ROW,
    UNKNOWN_ENROLLMENT_NO,
    CROSS_BLOCK_PREFERENCE
}
