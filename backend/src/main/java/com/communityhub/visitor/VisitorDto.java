package com.communityhub.visitor;

import java.time.Instant;

public record VisitorDto(
        Long id,
        Long communityId,
        Long flatId,
        String flatLabel,
        String visitorName,
        String purpose,
        VisitorStatus status,
        Instant expiresAt,
        Instant decidedAt,
        Instant expiredAt,
        String actionHint,
        Integer version,
        Instant createdAt,
        Instant updatedAt
) {
    public static final String EXPIRED_CALL_RESIDENT_HINT =
            "No reply received. Call the resident to confirm entry.";
}
