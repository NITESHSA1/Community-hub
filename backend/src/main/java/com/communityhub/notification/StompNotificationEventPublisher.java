package com.communityhub.notification;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Component
public class StompNotificationEventPublisher implements NotificationEventPublisher {

    private final SimpMessagingTemplate messagingTemplate;
    private final Clock clock;

    public StompNotificationEventPublisher(SimpMessagingTemplate messagingTemplate, Clock clock) {
        this.messagingTemplate = messagingTemplate;
        this.clock = clock;
    }

    @Override
    public void publish(Long recipientUserId, NotificationDto notification, long unreadCount) {
        NotificationEventDto envelope = new NotificationEventDto(
                "ntf-" + UUID.randomUUID(),
                "notification.created",
                1,
                Instant.now(clock),
                notification,
                unreadCount
        );
        messagingTemplate.convertAndSend(
                "/topic/users/" + recipientUserId + "/notifications",
                envelope
        );
    }
}
