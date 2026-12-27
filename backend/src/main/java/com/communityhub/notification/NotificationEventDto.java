package com.communityhub.notification;

import java.time.Instant;

public record NotificationEventDto(
        String eventId,
        String eventType,
        int version,
        Instant occurredAt,
        NotificationDto notification,
        long unreadCount
) {
}
