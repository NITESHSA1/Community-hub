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
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;
import java.util.Optional;

@Service
public class ComplaintService {

    private static final String CREATE_ENDPOINT = "POST:/api/v1/complaints";

    private final ComplaintRepository complaintRepository;
    private final AuthService authService;
    private final FlatMembershipService flatMembershipService;
    private final IdempotencyService idempotencyService;

    public ComplaintService(
            ComplaintRepository complaintRepository,
            AuthService authService,
            FlatMembershipService flatMembershipService,
            IdempotencyService idempotencyService
    ) {
        this.complaintRepository = complaintRepository;
        this.authService = authService;
        this.flatMembershipService = flatMembershipService;
        this.idempotencyService = idempotencyService;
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
        entity.setCategory(ComplaintCategory.UNCATEGORISED);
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
        return dto;
    }

    @Transactional(readOnly = true)
    public PageResponse<ComplaintDto> listComplaints(
            AuthenticatedUser principal,
            ComplaintStatus status,
            ComplaintCategory category,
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
                    pageable
            );
        } else {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view complaints");
        }

        List<ComplaintDto> content = result.getContent().stream().map(this::toDto).toList();
        return new PageResponse<>(content, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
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
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only admins can update complaint category or status");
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

        entity.setCategory(request.category());
        entity.setStatus(request.status());
        if (request.resolutionNotes() != null) {
            entity.setResolutionNotes(request.resolutionNotes().trim());
        }

        return toDto(complaintRepository.saveAndFlush(entity));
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
                entity.getStatus(),
                entity.getResolutionNotes(),
                entity.getVersion(),
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
