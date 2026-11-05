package com.fairroom.engine.ingestion;

/**
 * Represents a single validation error or warning raised on a specific CSV row and field.
 */
public record ValidationIssue(
        int rowNumber,
        String enrollmentNo,
        String field,
        ValidationErrorType errorType,
        String message
) {
}
