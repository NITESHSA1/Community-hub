package com.communityhub.complaint;

import com.communityhub.auth.AuthService;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.notification.NotificationService;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Service
public class ComplaintReminderService {

    static final int REMINDER_BATCH_SIZE = 100;
    private static final List<ComplaintStatus> OPEN_STATUSES = List.of(
            ComplaintStatus.OPEN,
            ComplaintStatus.IN_PROGRESS
    );

    private final ComplaintRepository complaintRepository;
    private final AuthService authService;
    private final NotificationService notificationService;
    private final ComplaintReminderProperties properties;
    private final Clock clock;
    private final TransactionTemplate readTx;
    private final TransactionTemplate writeTx;

    public ComplaintReminderService(
            ComplaintRepository complaintRepository,
            AuthService authService,
            NotificationService notificationService,
            ComplaintReminderProperties properties,
            Clock clock,
            PlatformTransactionManager transactionManager
    ) {
        this.complaintRepository = complaintRepository;
        this.authService = authService;
        this.notificationService = notificationService;
        this.properties = properties;
        this.clock = clock;
        this.readTx = new TransactionTemplate(transactionManager);
        this.readTx.setReadOnly(true);
        this.readTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.writeTx = new TransactionTemplate(transactionManager);
        this.writeTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public int sendOverdueReminders() {
        Instant now = Instant.now(clock);
        Instant cutoff = now.minus(Duration.ofHours(properties.overdueHours()));

        List<Long> candidateIds = readTx.execute(status -> complaintRepository.findOverdueOpenIds(
                OPEN_STATUSES,
                cutoff,
                PageRequest.of(0, REMINDER_BATCH_SIZE)
        ));
        if (candidateIds == null || candidateIds.isEmpty()) {
            return 0;
        }

        int remindedCount = 0;
        for (Long complaintId : candidateIds) {
            Boolean reminded = writeTx.execute(status -> {
                Optional<ComplaintEntity> opt = complaintRepository.findDetailedById(complaintId);
                if (opt.isEmpty()) {
                    return false;
                }
                ComplaintEntity c = opt.get();
                if (c.getOverdueRemindedAt() != null || !OPEN_STATUSES.contains(c.getStatus())) {
                    return false;
                }

                Long communityId = c.getCommunity().getId();
                List<UserEntity> admins = authService.getActiveUsersByRole(communityId, Role.ADMIN);
                if (admins.isEmpty()) {
                    // Leave overdue_reminded_at NULL so an admin added later still receives the reminder.
                    return false;
                }

                String flatLabel = c.getFlat().displayLabel();
                String title = c.getTitle();
                String categoryLabel = c.getCategory().name();
                String urgencyLabel = c.getUrgency().name();

                // Atomic conditional update without bumping complaints.version.
                int updated = complaintRepository.markOverdueRemindedIfUnset(complaintId, OPEN_STATUSES, now);
                if (updated == 0) {
                    return false;
                }

                notificationService.createOverdueRemindersInCurrentTx(
                        admins,
                        communityId,
                        complaintId,
                        flatLabel,
                        title,
                        categoryLabel,
                        urgencyLabel,
                        properties.overdueHours()
                );
                return true;
            });

            if (Boolean.TRUE.equals(reminded)) {
                remindedCount++;
            }
        }
        return remindedCount;
    }
}
