package com.fairroom.engine.ingestion;

import com.fairroom.engine.model.StudentRecord;

import java.util.List;

/**
 * Structured report produced by CsvValidationService.
 * One-sided preferences are logged as an informational statistic (oneSidedCount), never as an error.
 */
public record ValidationReport(
        List<StudentRecord> sanitizedStudents,
        List<ValidationIssue> issues,
        int totalRows,
        int oneSidedCount
) {
    public int errorCount() {
        return issues.size();
    }

    public boolean isValid() {
        return issues.isEmpty();
    }

    public boolean hasErrorType(ValidationErrorType type) {
        return issues.stream().anyMatch(i -> i.errorType() == type);
    }
}
