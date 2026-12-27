package com.communityhub.complaint;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record ComplaintSummaryDto(
        SummaryPeriod period,
        String timezone,
        Instant periodStart,
        Instant generatedAt,
        long totalCount,
        Map<ComplaintCategory, Long> byCategory,
        Map<ComplaintStatus, Long> byStatus,
        Map<ComplaintUrgency, Long> byUrgency,
        long openCount,
        List<ComplaintDto> openIssues
) {
}
