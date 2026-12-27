package com.communityhub.announcement;

import com.communityhub.auth.AuthService;
import com.communityhub.auth.AuthenticatedUser;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.common.ApiException;
import com.communityhub.common.IdempotencyService;
import com.communityhub.common.PageResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
public class AnnouncementService {

    static final String CREATE_ENDPOINT = "POST:/api/v1/announcements";
    private static final Set<Role> READ_ROLES = Set.of(Role.ADMIN, Role.RESIDENT, Role.GUARD);

    private final AnnouncementRepository announcementRepository;
    private final AuthService authService;
    private final IdempotencyService idempotencyService;
    private final Clock clock;

    public AnnouncementService(
            AnnouncementRepository announcementRepository,
            AuthService authService,
            IdempotencyService idempotencyService,
            Clock clock
    ) {
        this.announcementRepository = announcementRepository;
        this.authService = authService;
        this.idempotencyService = idempotencyService;
        this.clock = clock;
    }

    @Transactional
    public AnnouncementDto createAnnouncement(
            AuthenticatedUser principal,
            CreateAnnouncementRequest request,
            String rawIdempotencyKey
    ) {
        if (principal.role() != Role.ADMIN) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only admins can post announcements");
        }

        String idempotencyKey = idempotencyService.validateKey(rawIdempotencyKey);
        if (idempotencyKey != null) {
            Optional<AnnouncementDto> cached = idempotencyService.findCachedResponse(
                    idempotencyKey,
                    principal.userId(),
                    CREATE_ENDPOINT,
                    AnnouncementDto.class
            );
            if (cached.isPresent()) {
                return cached.get();
            }
        }

        UserEntity admin = authService.getActiveUserReference(principal.userId(), principal.communityId());
        Instant now = Instant.now(clock);

        AnnouncementEntity entity = new AnnouncementEntity();
        entity.setCommunity(admin.getCommunity());
        entity.setCreatedBy(admin);
        entity.setTitle(request.title().trim());
        entity.setBody(request.body().trim());
        entity.setCategory(request.category());
        entity.setCreatedAt(now);
        entity.setUpdatedAt(now);

        AnnouncementDto dto = toDto(announcementRepository.saveAndFlush(entity));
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
    public PageResponse<AnnouncementDto> listAnnouncements(
            AuthenticatedUser principal,
            int page,
            int size
    ) {
        if (!READ_ROLES.contains(principal.role())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You do not have permission to view announcements");
        }

        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);
        Page<AnnouncementEntity> result = announcementRepository.findByCommunityIdOrdered(
                principal.communityId(),
                PageRequest.of(safePage, safeSize)
        );
        List<AnnouncementDto> content = result.getContent().stream().map(this::toDto).toList();
        return new PageResponse<>(content, result.getNumber(), result.getSize(), result.getTotalElements(), result.getTotalPages());
    }

    private AnnouncementDto toDto(AnnouncementEntity entity) {
        return new AnnouncementDto(
                entity.getId(),
                entity.getCommunity().getId(),
                entity.getTitle(),
                entity.getBody(),
                entity.getCategory(),
                entity.getCreatedBy().getFullName(),
                entity.getCreatedAt()
        );
    }
}
