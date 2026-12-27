package com.communityhub.complaint;

import java.time.Instant;

public record ComplaintDto(
        Long id,
        Long communityId,
        Long flatId,
        String flatLabel,
        Long createdByUserId,
        String createdByName,
        String title,
        String description,
        String locationZone,
        ComplaintCategory category,
        ComplaintUrgency urgency,
        ComplaintStatus status,
        String resolutionNotes,
        int version,
        Instant createdAt,
        Instant updatedAt
) {
}
