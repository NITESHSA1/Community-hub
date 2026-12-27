package com.communityhub.notification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class NotificationEventListener {

    private static final Logger log = LoggerFactory.getLogger(NotificationEventListener.class);

    private final NotificationService notificationService;

    public NotificationEventListener(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onComplaintCreated(DomainNotificationEvents.ComplaintCreatedEvent event) {
        try {
            notificationService.notifyAdminsOfNewComplaint(
                    event.communityId(),
                    event.complaintId(),
                    event.flatLabel(),
                    event.title(),
                    event.categoryLabel(),
                    event.urgencyLabel()
            );
        } catch (RuntimeException ex) {
            log.error("Notification failed after complaint creation [complaintId={}]", event.complaintId(), ex);
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onComplaintStatusChanged(DomainNotificationEvents.ComplaintStatusChangedEvent event) {
        try {
            notificationService.notifyResidentsOfComplaintStatusChange(
                    event.communityId(),
                    event.flatId(),
                    event.complaintId(),
                    event.title(),
                    event.newStatusLabel()
            );
        } catch (RuntimeException ex) {
            log.error("Notification failed after complaint status change [complaintId={}]", event.complaintId(), ex);
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onVisitorRequested(DomainNotificationEvents.VisitorRequestedEvent event) {
        try {
            notificationService.notifyResidentsOfVisitorRequest(
                    event.communityId(),
                    event.flatId(),
                    event.visitorId(),
                    event.visitorName(),
                    event.purpose(),
                    event.flatLabel()
            );
        } catch (RuntimeException ex) {
            log.error("Notification failed after visitor request [visitorId={}]", event.visitorId(), ex);
        }
    }
}
