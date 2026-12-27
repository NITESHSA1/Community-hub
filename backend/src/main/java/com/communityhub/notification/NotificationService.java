package com.communityhub.notification;

import com.communityhub.auth.AuthService;
import com.communityhub.auth.AuthenticatedUser;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.common.ApiException;
import com.communityhub.common.PageResponse;
import com.communityhub.flat.FlatMembershipService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class NotificationService {

    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);
    private static final int MAX_TITLE_LENGTH = 140;
    private static final int MAX_MESSAGE_LENGTH = 500;

    private final NotificationRepository notificationRepository;
    private final AuthService authService;
    private final FlatMembershipService flatMembershipService;
    private final NotificationEventPublisher eventPublisher;
    private final Clock clock;
    private final TransactionTemplate writeTx;

    public NotificationService(
            NotificationRepository notificationRepository,
            AuthService authService,
            FlatMembershipService flatMembershipService,
            NotificationEventPublisher eventPublisher,
            Clock clock,
            PlatformTransactionManager transactionManager
    ) {
        this.notificationRepository = notificationRepository;
        this.authService = authService;
        this.flatMembershipService = flatMembershipService;
        this.eventPublisher = eventPublisher;
        this.clock = clock;
        this.writeTx = new TransactionTemplate(transactionManager);
        this.writeTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Transactional(readOnly = true)
    public PageResponse<NotificationDto> listNotifications(
            AuthenticatedUser principal,
            boolean unreadOnly,
            int page,
            int size
    ) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        Pageable pageable = PageRequest.of(
                safePage,
                safeSize,
                Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"))
        );

        Page<NotificationEntity> result = notificationRepository.findByRecipient(
                principal.communityId(),
                principal.userId(),
                unreadOnly,
                pageable
        );
        List<NotificationDto> content = result.getContent().stream().map(this::toDto).toList();
        return new PageResponse<>(content, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public UnreadCountDto getUnreadCount(AuthenticatedUser principal) {
        long count = notificationRepository.countByCommunity_IdAndRecipientUser_IdAndReadFalse(
                principal.communityId(),
                principal.userId()
        );
        return new UnreadCountDto(count);
    }

    @Transactional
    public NotificationDto markRead(AuthenticatedUser principal, Long notificationId) {
        // Filter by both community and recipient user; return 404 (not 403) so IDs cannot be probed.
        NotificationEntity entity = notificationRepository.findByIdAndCommunity_IdAndRecipientUser_Id(
                        notificationId,
                        principal.communityId(),
                        principal.userId()
                )
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Notification not found"));

        if (!entity.isRead()) {
            entity.setRead(true);
            entity.setReadAt(Instant.now(clock).truncatedTo(ChronoUnit.MILLIS));
            entity = notificationRepository.saveAndFlush(entity);
        }
        return toDto(entity);
    }

    @Transactional
    public MarkAllReadResponse markAllRead(AuthenticatedUser principal) {
        int updated = notificationRepository.markAllReadForRecipient(
                principal.communityId(),
                principal.userId(),
                Instant.now(clock)
        );
        long remaining = notificationRepository.countByCommunity_IdAndRecipientUser_IdAndReadFalse(
                principal.communityId(),
                principal.userId()
        );
        return new MarkAllReadResponse(updated, remaining);
    }

    public void notifyAdminsOfNewComplaint(
            Long communityId,
            Long complaintId,
            String flatLabel,
            String title,
            String categoryLabel,
            String urgencyLabel
    ) {
        List<UserEntity> admins = authService.getActiveUsersByRole(communityId, Role.ADMIN);
        String nTitle = truncate("New complaint: " + safeText(title), MAX_TITLE_LENGTH);
        String nMessage = truncate(
                "Flat " + safeText(flatLabel) + " (" + safeText(urgencyLabel) + ", " + safeText(categoryLabel) + ")",
                MAX_MESSAGE_LENGTH
        );
        for (UserEntity admin : admins) {
            createSafelyInNewTx(
                    communityId,
                    admin.getId(),
                    NotificationType.COMPLAINT_CREATED,
                    nTitle,
                    nMessage,
                    NotificationReferenceType.COMPLAINT,
                    complaintId,
                    "COMPLAINT_CREATED:" + complaintId + ":" + admin.getId()
            );
        }
    }

    public void notifyResidentsOfComplaintStatusChange(
            Long communityId,
            Long flatId,
            Long complaintId,
            String title,
            String newStatusLabel
    ) {
        List<Long> residentIds = flatMembershipService.getActiveResidentUserIdsForFlat(flatId, communityId);
        String nTitle = truncate("Complaint status updated", MAX_TITLE_LENGTH);
        String nMessage = truncate(
                safeText(title) + " is now " + safeText(newStatusLabel),
                MAX_MESSAGE_LENGTH
        );
        for (Long residentId : residentIds) {
            createSafelyInNewTx(
                    communityId,
                    residentId,
                    NotificationType.COMPLAINT_STATUS_CHANGED,
                    nTitle,
                    nMessage,
                    NotificationReferenceType.COMPLAINT,
                    complaintId,
                    null
            );
        }
    }

    public void notifyResidentsOfVisitorRequest(
            Long communityId,
            Long flatId,
            Long visitorId,
            String visitorName,
            String purpose,
            String flatLabel
    ) {
        List<Long> residentIds = flatMembershipService.getActiveResidentUserIdsForFlat(flatId, communityId);
        String nTitle = truncate("Visitor waiting: " + safeText(visitorName), MAX_TITLE_LENGTH);
        String nMessage = truncate(
                safeText(purpose) + " for Flat " + safeText(flatLabel),
                MAX_MESSAGE_LENGTH
        );
        for (Long residentId : residentIds) {
            createSafelyInNewTx(
                    communityId,
                    residentId,
                    NotificationType.VISITOR_REQUESTED,
                    nTitle,
                    nMessage,
                    NotificationReferenceType.VISITOR,
                    visitorId,
                    "VISITOR_REQUESTED:" + visitorId + ":" + residentId
            );
        }
    }

    /**
     * Inserts overdue complaint reminders inside the caller's active transaction so
     * updating {@code complaints.overdue_reminded_at} and creating notifications commit atomically.
     */
    public int createOverdueRemindersInCurrentTx(
            List<UserEntity> admins,
            Long communityId,
            Long complaintId,
            String flatLabel,
            String title,
            String categoryLabel,
            String urgencyLabel,
            int overdueHours
    ) {
        String nTitle = truncate(
                "Reminder: Complaint open over " + overdueHours + (overdueHours == 1 ? " hour" : " hours"),
                MAX_TITLE_LENGTH
        );
        String nMessage = truncate(
                safeText(title) + " - Flat " + safeText(flatLabel)
                        + " (" + safeText(urgencyLabel) + ", " + safeText(categoryLabel) + ")",
                MAX_MESSAGE_LENGTH
        );
        String dedupeKey = "COMPLAINT_OVERDUE:" + complaintId;
        Instant now = Instant.now(clock).truncatedTo(ChronoUnit.MILLIS);
        int created = 0;

        for (UserEntity admin : admins) {
            if (notificationRepository.existsByRecipientUser_IdAndDedupeKey(admin.getId(), dedupeKey)) {
                continue;
            }
            NotificationEntity entity = buildEntity(
                    admin,
                    NotificationType.COMPLAINT_OVERDUE_REMINDER,
                    nTitle,
                    nMessage,
                    NotificationReferenceType.COMPLAINT,
                    complaintId,
                    dedupeKey,
                    now
            );
            NotificationDto dto = toDto(notificationRepository.saveAndFlush(entity));
            long unreadCount = notificationRepository.countByCommunity_IdAndRecipientUser_IdAndReadFalse(
                    communityId,
                    admin.getId()
            );
            publishAfterCommit(admin.getId(), dto, unreadCount);
            created++;
        }
        return created;
    }

    private void createSafelyInNewTx(
            Long communityId,
            Long recipientUserId,
            NotificationType type,
            String title,
            String message,
            NotificationReferenceType referenceType,
            Long referenceId,
            String dedupeKey
    ) {
        try {
            writeTx.executeWithoutResult(status -> {
                if (dedupeKey != null
                        && notificationRepository.existsByRecipientUser_IdAndDedupeKey(recipientUserId, dedupeKey)) {
                    return;
                }
                UserEntity recipient = authService.getActiveUserReference(recipientUserId, communityId);
                NotificationEntity entity = buildEntity(
                        recipient,
                        type,
                        title,
                        message,
                        referenceType,
                        referenceId,
                        dedupeKey,
                        Instant.now(clock).truncatedTo(ChronoUnit.MILLIS)
                );
                NotificationDto dto = toDto(notificationRepository.saveAndFlush(entity));
                long unreadCount = notificationRepository.countByCommunity_IdAndRecipientUser_IdAndReadFalse(
                        communityId,
                        recipientUserId
                );
                publishAfterCommit(recipientUserId, dto, unreadCount);
            });
        } catch (DataIntegrityViolationException ex) {
            log.debug("Skipped duplicate notification [type={}, refType={}, refId={}]",
                    type, referenceType, referenceId);
        } catch (RuntimeException ex) {
            log.error("Failed to persist notification [type={}, refType={}, refId={}]",
                    type, referenceType, referenceId, ex);
        }
    }

    private NotificationEntity buildEntity(
            UserEntity recipient,
            NotificationType type,
            String title,
            String message,
            NotificationReferenceType referenceType,
            Long referenceId,
            String dedupeKey,
            Instant now
    ) {
        NotificationEntity entity = new NotificationEntity();
        entity.setCommunity(recipient.getCommunity());
        entity.setRecipientUser(recipient);
        entity.setType(type);
        entity.setTitle(title);
        entity.setMessage(message);
        entity.setReferenceType(referenceType);
        entity.setReferenceId(referenceId);
        entity.setDedupeKey(dedupeKey);
        entity.setRead(false);
        entity.setCreatedAt(now);
        return entity;
    }

    private void publishAfterCommit(Long recipientUserId, NotificationDto dto, long unreadCount) {
        Runnable task = () -> {
            try {
                eventPublisher.publish(recipientUserId, dto, unreadCount);
            } catch (RuntimeException ex) {
                log.warn("Failed to push live notification over WebSocket [recipientUserId={}, notificationId={}]",
                        recipientUserId, dto.id(), ex);
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    task.run();
                }
            });
        } else {
            task.run();
        }
    }

    private NotificationDto toDto(NotificationEntity entity) {
        return new NotificationDto(
                entity.getId(),
                entity.getType(),
                entity.getTitle(),
                entity.getMessage(),
                entity.getReferenceType(),
                entity.getReferenceId(),
                entity.isRead(),
                entity.getReadAt(),
                entity.getCreatedAt()
        );
    }

    private static String safeText(String value) {
        return value == null ? "" : value.trim();
    }

    private static String truncate(String value, int maxLength) {
        String trimmed = safeText(value);
        if (trimmed.length() <= maxLength) {
            return trimmed;
        }
        return trimmed.substring(0, maxLength - 3) + "...";
    }
}
