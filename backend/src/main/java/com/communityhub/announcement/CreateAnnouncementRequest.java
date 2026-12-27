package com.communityhub.announcement;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateAnnouncementRequest(
        @NotBlank(message = "title is required")
        @Size(max = 140, message = "title must be at most 140 characters")
        String title,

        @NotBlank(message = "body is required")
        @Size(max = 2000, message = "body must be at most 2000 characters")
        String body,

        @NotNull(message = "category is required")
        AnnouncementCategory category
) {
}
