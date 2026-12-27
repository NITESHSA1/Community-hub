package com.communityhub.visitor;

import com.communityhub.auth.AuthService;
import com.communityhub.auth.AuthenticatedUser;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.common.ApiException;
import com.communityhub.common.IdempotencyService;
import com.communityhub.common.PageResponse;
import com.communityhub.flat.FlatEntity;
import com.communityhub.flat.FlatMembershipService;
import com.communityhub.notification.DomainNotificationEvents;
import org.springframework.context.ApplicationEventPublisher;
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
import java.util.List;
import java.util.Optional;

@Service
public class VisitorService {

    static final String CREATE_ENDPOINT = "POST:/api/v1/visitors";
    static final int EXPIRY_BATCH_SIZE = 100;

    private final VisitorRepository visitorRepository;
    private final AuthService authService;
    private final FlatMembershipService flatMembershipService;
    private final IdempotencyService idempotencyService;
    private final VisitorProperties visitorProperties;
    private final VisitorEventPublisher eventPublisher;
    private final ApplicationEventPublisher domainEventPublisher;
    private final Clock clock;
    private final TransactionTemplate writeTx;
    private final TransactionTemplate readTx;

    public VisitorService(
            VisitorRepository visitorRepository,
            AuthService authService,
            FlatMembershipService flatMembershipService,
            IdempotencyService idempotencyService,
            VisitorProperties visitorProperties,
            VisitorEventPublisher eventPublisher,
            ApplicationEventPublisher domainEventPublisher,
            Clock clock,
            PlatformTransactionManager transactionManager
    ) {
        this.visitorRepository = visitorRepository;
        this.authService = authService;
        this.flatMembershipService = flatMembershipService;
        this.idempotencyService = idempotencyService;
        this.visitorProperties = visitorProperties;
        this.eventPublisher = eventPublisher;
        this.domainEventPublisher = domainEventPublisher;
        this.clock = clock;
        this.writeTx = new TransactionTemplate(transactionManager);
        this.writeTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.readTx = new TransactionTemplate(transactionManager);
        this.readTx.setReadOnly(true);
        this.readTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public VisitorDto createVisitor(
            AuthenticatedUser principal,
            CreateVisitorRequest request,
            String rawIdempotencyKey
    ) {
        if (principal.role() != Role.GUARD) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only guards can register visitors");
        }

        String idempotencyKey = idempotencyService.validateKey(rawIdempotencyKey);

        return writeTx.execute(status -> {
            if (idempotencyKey != null) {
                Optional<VisitorDto> cached = idempotencyService.findCachedResponse(
                        idempotencyKey,
                        principal.userId(),
                        CREATE_ENDPOINT,
                        VisitorDto.class
                );
                if (cached.isPresent()) {
                    return cached.get();
                }
            }

            FlatEntity flat = flatMembershipService.findActiveFlatInCommunity(
                            request.flatId(),
                            principal.communityId()
                    )
                    .orElseThrow(() -> new ApiException(
                            HttpStatus.NOT_FOUND,
                            "NOT_FOUND",
                            "Selected flat was not found in your community"
                    ));

            UserEntity guard = authService.getActiveUserReference(principal.userId(), principal.communityId());
            Instant now = Instant.now(clock);

            VisitorEntity entity = new VisitorEntity();
            entity.setCommunity(guard.getCommunity());
            entity.setFlat(flat);
            entity.setVisitorName(request.visitorName().trim());
            entity.setPurpose(request.purpose().trim());
            entity.setStatus(VisitorStatus.PENDING);
            entity.setLoggedByGuard(guard);
            entity.setExpiresAt(now.plusSeconds(visitorProperties.approvalTimeoutSeconds()));
            entity.setCreatedAt(now);
            entity.setUpdatedAt(now);

            VisitorDto dto = toDto(visitorRepository.saveAndFlush(entity));

            if (idempotencyKey != null) {
                idempotencyService.saveResponse(
                        idempotencyKey,
                        principal.userId(),
                        principal.communityId(),
                        CREATE_ENDPOINT,
                        HttpStatus.CREATED.value(),
                        dto
                );
            }

            publishAfterCommit("visitor.requested", dto);
            domainEventPublisher.publishEvent(new DomainNotificationEvents.VisitorRequestedEvent(
                    dto.communityId(),
                    dto.flatId(),
                    dto.id(),
                    dto.visitorName(),
                    dto.purpose(),
                    dto.flatLabel()
            ));
            return dto;
        });
    }

    @Transactional(readOnly = true)
    public PageResponse<VisitorDto> listVisitors(
            AuthenticatedUser principal,
            VisitorStatus statusFilter,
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

        Page<VisitorEntity> result;
        if (principal.role() == Role.GUARD) {
            result = visitorRepository.findAllByCommunityIdAndStatus(
                    principal.communityId(),
                    statusFilter,
                    pageable
            );
        } else if (principal.role() == Role.RESIDENT) {
            List<Long> flatIds = flatMembershipService.getActiveFlatIdsForUser(
                    principal.userId(),
                    principal.communityId()
            );
            if (flatIds.isEmpty()) {
                return new PageResponse<>(List.of(), safePage, safeSize, 0, 0);
            }
            result = visitorRepository.findByCommunityIdAndFlatIds(
                    principal.communityId(),
                    flatIds,
                    statusFilter,
                    pageable
            );
        } else {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view visitors");
        }

        List<VisitorDto> content = result.getContent().stream().map(this::toDto).toList();
        return new PageResponse<>(content, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public VisitorDto getVisitor(AuthenticatedUser principal, Long visitorId) {
        if (principal.role() != Role.GUARD && principal.role() != Role.RESIDENT) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view visitors");
        }

        VisitorEntity entity = findScopedOrNotFound(principal, visitorId);
        return toDto(entity);
    }

    public VisitorDto decideVisitor(
            AuthenticatedUser principal,
            Long visitorId,
            VisitorDecisionRequest request
    ) {
        if (principal.role() != Role.RESIDENT) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only residents can approve or reject visitors");
        }

        Instant now = Instant.now(clock);
        VisitorDto decided = writeTx.execute(status -> {
            // Confirm existence and flat ownership first (404 for foreign/missing IDs).
            findScopedOrNotFound(principal, visitorId);

            UserEntity decider = authService.getActiveUserReference(principal.userId(), principal.communityId());
            int updated = visitorRepository.decideIfPendingAndNotExpired(
                    visitorId,
                    principal.communityId(),
                    VisitorStatus.PENDING,
                    request.decision().targetStatus(),
                    decider,
                    now
            );

            if (updated == 0) {
                return null;
            }

            VisitorEntity refreshed = visitorRepository.findDetailedByIdAndCommunityId(
                            visitorId,
                            principal.communityId()
                    )
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Visitor not found"));
            VisitorDto dto = toDto(refreshed);
            publishAfterCommit(request.decision().eventType(), dto);
            return dto;
        });

        if (decided != null) {
            return decided;
        }

        // Read committed state in a fresh transaction (avoids stale REPEATABLE READ snapshots on MySQL 8).
        VisitorDto current = readTx.execute(status -> {
            VisitorEntity entity = findScopedOrNotFound(principal, visitorId);
            return toDto(entity);
        });

        if (current != null && (current.status() == VisitorStatus.EXPIRED_NO_REPLY
                || (current.status() == VisitorStatus.PENDING && !current.expiresAt().isAfter(now)))) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "VISITOR_EXPIRED",
                    "This visitor request has expired. Please call the gate if needed."
            );
        }

        throw new ApiException(
                HttpStatus.CONFLICT,
                "VISITOR_ALREADY_DECIDED",
                "This visitor request has already been decided."
        );
    }

    public int expireOverdueVisitors() {
        Instant now = Instant.now(clock);
        List<Long> candidateIds = readTx.execute(status -> visitorRepository.findOverduePendingIds(
                VisitorStatus.PENDING,
                now,
                PageRequest.of(0, EXPIRY_BATCH_SIZE)
        ));
        if (candidateIds == null || candidateIds.isEmpty()) {
            return 0;
        }

        int expiredCount = 0;
        for (Long id : candidateIds) {
            Boolean expired = writeTx.execute(status -> {
                int updated = visitorRepository.expireIfPendingAndOverdue(
                        id,
                        VisitorStatus.PENDING,
                        VisitorStatus.EXPIRED_NO_REPLY,
                        now
                );
                if (updated == 0) {
                    return false;
                }
                visitorRepository.findById(id).ifPresent(entity -> {
                    VisitorDto dto = toDto(entity);
                    publishAfterCommit("visitor.timeout", dto);
                });
                return true;
            });
            if (Boolean.TRUE.equals(expired)) {
                expiredCount++;
            }
        }
        return expiredCount;
    }

    private VisitorEntity findScopedOrNotFound(AuthenticatedUser principal, Long visitorId) {
        VisitorEntity entity = visitorRepository.findDetailedByIdAndCommunityId(
                        visitorId,
                        principal.communityId()
                )
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Visitor not found"));

        if (principal.role() == Role.RESIDENT) {
            List<Long> flatIds = flatMembershipService.getActiveFlatIdsForUser(
                    principal.userId(),
                    principal.communityId()
            );
            if (!flatIds.contains(entity.getFlat().getId())) {
                // Return 404 (not 403) so residents cannot probe visitor IDs in other flats.
                throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Visitor not found");
            }
        }
        return entity;
    }

    private void publishAfterCommit(String eventType, VisitorDto dto) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    eventPublisher.publish(eventType, dto);
                }
            });
        } else {
            eventPublisher.publish(eventType, dto);
        }
    }

    private VisitorDto toDto(VisitorEntity entity) {
        String hint = entity.getStatus() == VisitorStatus.EXPIRED_NO_REPLY
                ? VisitorDto.EXPIRED_CALL_RESIDENT_HINT
                : null;
        return new VisitorDto(
                entity.getId(),
                entity.getCommunity().getId(),
                entity.getFlat().getId(),
                entity.getFlat().displayLabel(),
                entity.getVisitorName(),
                entity.getPurpose(),
                entity.getStatus(),
                entity.getExpiresAt(),
                entity.getDecidedAt(),
                entity.getExpiredAt(),
                hint,
                entity.getVersion(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
