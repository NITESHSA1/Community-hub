package com.communityhub.notification;

public interface NotificationEventPublisher {
    void publish(Long recipientUserId, NotificationDto notification, long unreadCount);
}
