package com.communityhub.notification;

public final class DomainNotificationEvents {

    private DomainNotificationEvents() {
    }

    public record ComplaintCreatedEvent(
            Long communityId,
            Long complaintId,
            String flatLabel,
            String title,
            String categoryLabel,
            String urgencyLabel
    ) {
    }

    public record ComplaintStatusChangedEvent(
            Long communityId,
            Long flatId,
            Long complaintId,
            String title,
            String newStatusLabel
    ) {
    }

    public record VisitorRequestedEvent(
            Long communityId,
            Long flatId,
            Long visitorId,
            String visitorName,
            String purpose,
            String flatLabel
    ) {
    }
}
