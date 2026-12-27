package com.communityhub.visitor;

import java.time.Instant;

public record VisitorEventDto(
        String eventId,
        String eventType,
        int version,
        Instant occurredAt,
        VisitorDto payload
) {
}
