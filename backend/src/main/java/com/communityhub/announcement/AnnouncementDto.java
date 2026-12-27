package com.communityhub.announcement;

import java.time.Instant;

public record AnnouncementDto(
        Long id,
        Long communityId,
        String title,
        String body,
        AnnouncementCategory category,
        String postedByName,
        Instant createdAt
) {
}
