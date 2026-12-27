package com.communityhub.notification;

import java.time.Instant;

public record NotificationDto(
        Long id,
        NotificationType type,
        String title,
        String message,
        NotificationReferenceType referenceType,
        Long referenceId,
        boolean read,
        Instant readAt,
        Instant createdAt
) {
}
