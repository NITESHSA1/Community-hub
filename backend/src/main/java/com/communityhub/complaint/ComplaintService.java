package com.communityhub.complaint;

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
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

@Service
public class ComplaintService {

    private static final String CREATE_ENDPOINT = "POST:/api/v1/complaints";
    private static final int OPEN_ISSUES_LIMIT = 100;
    private static final List<ComplaintStatus> OPEN_STATUSES = List.of(
            ComplaintStatus.OPEN,
            ComplaintStatus.IN_PROGRESS
    );

    private final ComplaintRepository complaintRepository;
    private final AuthService authService;
    private final FlatMembershipService flatMembershipService;
    private final IdempotencyService idempotencyService;
    private final ApplicationEventPublisher eventPublisher;
    private final Clock clock;

    public ComplaintService(
            ComplaintRepository complaintRepository,
            AuthService authService,
            FlatMembershipService flatMembershipService,
            IdempotencyService idempotencyService,
            ApplicationEventPublisher eventPublisher,
            Clock clock
    ) {
        this.complaintRepository = complaintRepository;
        this.authService = authService;
        this.flatMembershipService = flatMembershipService;
        this.idempotencyService = idempotencyService;
        this.eventPublisher = eventPublisher;
        this.clock = clock;
    }

    @Transactional
    public ComplaintDto createComplaint(
            AuthenticatedUser principal,
            CreateComplaintRequest request,
            String rawIdempotencyKey
    ) {
        if (principal.role() != Role.RESIDENT) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only residents can submit complaints");
        }

        if (request.category() == ComplaintCategory.UNCATEGORISED) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_CATEGORY",
                    "Please choose a specific complaint category"
            );
        }

        String idempotencyKey = idempotencyService.validateKey(rawIdempotencyKey);
        if (idempotencyKey != null) {
            Optional<ComplaintDto> cached = idempotencyService.findCachedResponse(
                    idempotencyKey,
                    principal.userId(),
                    CREATE_ENDPOINT,
                    ComplaintDto.class
            );
            if (cached.isPresent()) {
                return cached.get();
            }
        }

        List<FlatEntity> flats = flatMembershipService.getActiveFlatsForUser(
                principal.userId(),
                principal.communityId()
        );
        if (flats.isEmpty()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "NO_ACTIVE_FLAT", "No active flat is assigned to your account");
        }

        FlatEntity targetFlat = resolveTargetFlat(flats, request.flatId());
        UserEntity creator = authService.getActiveUserReference(principal.userId(), principal.communityId());

        ComplaintEntity entity = new ComplaintEntity();
        entity.setCommunity(creator.getCommunity());
        entity.setFlat(targetFlat);
        entity.setCreatedBy(creator);
        entity.setTitle(request.title().trim());
        entity.setDescription(request.description() != null ? request.description().trim() : null);
        entity.setLocationZone(request.locationZone().trim());
        entity.setCategory(request.category());
        entity.setUrgency(request.urgency());
        entity.setStatus(ComplaintStatus.OPEN);

        ComplaintDto dto = toDto(complaintRepository.saveAndFlush(entity));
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
        eventPublisher.publishEvent(new DomainNotificationEvents.ComplaintCreatedEvent(
                dto.communityId(),
                dto.id(),
                dto.flatLabel(),
                dto.title(),
                dto.category().name(),
                dto.urgency().name()
        ));
        return dto;
    }

    @Transactional(readOnly = true)
    public PageResponse<ComplaintDto> listComplaints(
            AuthenticatedUser principal,
            ComplaintStatus status,
            ComplaintCategory category,
            ComplaintUrgency urgency,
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

        Page<ComplaintEntity> result;
        if (principal.role() == Role.ADMIN) {
            result = complaintRepository.findAllFilteredByCommunityId(
                    principal.communityId(),
                    status,
                    category,
                    urgency,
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
            result = complaintRepository.findByCommunityIdAndFlatIds(
                    principal.communityId(),
                    flatIds,
                    status,
                    category,
                    urgency,
                    pageable
            );
        } else {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view complaints");
        }

        List<ComplaintDto> content = result.getContent().stream().map(this::toDto).toList();
        return new PageResponse<>(content, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    @Transactional(readOnly = true)
    public ComplaintSummaryDto getSummary(AuthenticatedUser principal, SummaryPeriod period) {
        if (principal.role() != Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only admins can view the complaint summary");
        }

        SummaryPeriod safePeriod = period != null ? period : SummaryPeriod.TODAY;
        UserEntity admin = authService.getActiveUserReference(principal.userId(), principal.communityId());
        ZoneId zone = parseZone(admin.getCommunity().getTimezone());
        Instant now = Instant.now(clock);
        Instant periodStart = computePeriodStart(now, zone, safePeriod);

        Long communityId = principal.communityId();
        long totalCount = complaintRepository.countTotalSince(communityId, periodStart);

        Map<ComplaintCategory, Long> byCategory = new EnumMap<>(ComplaintCategory.class);
        for (ComplaintCategory cat : ComplaintCategory.values()) {
            if (cat != ComplaintCategory.UNCATEGORISED) {
                byCategory.put(cat, 0L);
            }
        }
        for (Object[] row : complaintRepository.countByCategorySince(communityId, periodStart)) {
            ComplaintCategory cat = (ComplaintCategory) row[0];
            long count = ((Number) row[1]).longValue();
            if (cat != ComplaintCategory.UNCATEGORISED || count > 0) {
                byCategory.put(cat, count);
            }
        }

        Map<ComplaintStatus, Long> byStatus = new EnumMap<>(ComplaintStatus.class);
        for (ComplaintStatus st : ComplaintStatus.values()) {
            byStatus.put(st, 0L);
        }
        for (Object[] row : complaintRepository.countByStatusSince(communityId, periodStart)) {
            byStatus.put((ComplaintStatus) row[0], ((Number) row[1]).longValue());
        }

        Map<ComplaintUrgency, Long> byUrgency = new EnumMap<>(ComplaintUrgency.class);
        for (ComplaintUrgency u : ComplaintUrgency.values()) {
            byUrgency.put(u, 0L);
        }
        for (Object[] row : complaintRepository.countByUrgencySince(communityId, periodStart)) {
            byUrgency.put((ComplaintUrgency) row[0], ((Number) row[1]).longValue());
        }

        long openCount = complaintRepository.countOpenByCommunityId(communityId, OPEN_STATUSES);
        List<ComplaintDto> openIssues = complaintRepository.findOpenByCommunityId(
                        communityId,
                        OPEN_STATUSES,
                        PageRequest.of(0, OPEN_ISSUES_LIMIT)
                )
                .stream()
                .map(this::toDto)
                .toList();

        return new ComplaintSummaryDto(
                safePeriod,
                zone.getId(),
                periodStart,
                now,
                totalCount,
                byCategory,
                byStatus,
                byUrgency,
                openCount,
                openIssues
        );
    }

    @Transactional(readOnly = true)
    public ComplaintDto getComplaint(AuthenticatedUser principal, Long complaintId) {
        if (principal.role() != Role.ADMIN && principal.role() != Role.RESIDENT) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view complaints");
        }

        ComplaintEntity entity = complaintRepository.findDetailedByIdAndCommunityId(
                        complaintId,
                        principal.communityId()
                )
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Complaint not found"));

        if (principal.role() == Role.RESIDENT) {
            List<Long> flatIds = flatMembershipService.getActiveFlatIdsForUser(
                    principal.userId(),
                    principal.communityId()
            );
            if (!flatIds.contains(entity.getFlat().getId())) {
                // Return 404 (not 403) so residents cannot probe which complaint IDs exist in other flats.
                throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Complaint not found");
            }
        }

        return toDto(entity);
    }

    @Transactional
    public ComplaintDto updateComplaint(AuthenticatedUser principal, Long complaintId, UpdateComplaintRequest request) {
        if (principal.role() != Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only admins can update complaint category, urgency, or status");
        }

        ComplaintEntity entity = complaintRepository.findDetailedByIdAndCommunityId(
                        complaintId,
                        principal.communityId()
                )
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Complaint not found"));

        if (!Objects.equals(entity.getVersion(), request.version())) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "CONFLICT",
                    "Complaint was modified by another request. Please refresh and retry."
            );
        }

        if (!entity.getStatus().canTransitionTo(request.status())) {
            throw new ApiException(
                    HttpStatus.CONFLICT,
                    "INVALID_STATUS_TRANSITION",
                    "Cannot transition complaint status from " + entity.getStatus() + " to " + request.status()
            );
        }

        if (request.category() == ComplaintCategory.UNCATEGORISED
                && entity.getCategory() != ComplaintCategory.UNCATEGORISED) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_CATEGORY",
                    "Cannot reset a categorised complaint back to UNCATEGORISED"
            );
        }

        ComplaintStatus previousStatus = entity.getStatus();
        entity.setCategory(request.category());
        entity.setUrgency(request.urgency());
        entity.setStatus(request.status());
        if (request.resolutionNotes() != null) {
            entity.setResolutionNotes(request.resolutionNotes().trim());
        }

        ComplaintDto dto = toDto(complaintRepository.saveAndFlush(entity));
        if (previousStatus != dto.status()) {
            eventPublisher.publishEvent(new DomainNotificationEvents.ComplaintStatusChangedEvent(
                    dto.communityId(),
                    dto.flatId(),
                    dto.id(),
                    dto.title(),
                    dto.status().name()
            ));
        }
        return dto;
    }

    static Instant computePeriodStart(Instant now, ZoneId zone, SummaryPeriod period) {
        LocalDate today = now.atZone(zone).toLocalDate();
        LocalDate startDate = switch (period) {
            case TODAY -> today;
            case WEEK -> today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            case MONTH -> today.withDayOfMonth(1);
        };
        return startDate.atStartOfDay(zone).toInstant();
    }

    private ZoneId parseZone(String timezone) {
        if (timezone == null || timezone.isBlank()) {
            return ZoneOffset.UTC;
        }
        try {
            return ZoneId.of(timezone.trim());
        } catch (DateTimeException ex) {
            return ZoneOffset.UTC;
        }
    }

    private FlatEntity resolveTargetFlat(List<FlatEntity> activeFlats, Long requestedFlatId) {
        if (requestedFlatId == null) {
            return activeFlats.get(0);
        }
        return activeFlats.stream()
                .filter(f -> Objects.equals(f.getId(), requestedFlatId))
                .findFirst()
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "NOT_FOUND",
                        "Selected flat was not found for your account"
                ));
    }

    private ComplaintDto toDto(ComplaintEntity entity) {
        return new ComplaintDto(
                entity.getId(),
                entity.getCommunity().getId(),
                entity.getFlat().getId(),
                entity.getFlat().displayLabel(),
                entity.getCreatedBy().getId(),
                entity.getCreatedBy().getFullName(),
                entity.getTitle(),
                entity.getDescription(),
                entity.getLocationZone(),
                entity.getCategory(),
                entity.getUrgency(),
                entity.getStatus(),
                entity.getResolutionNotes(),
                entity.getVersion(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
