package com.communityhub.complaint;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateComplaintRequest(
        Long flatId,

        @NotBlank(message = "title is required")
        @Size(max = 120, message = "title must be at most 120 characters")
        String title,

        @Size(max = 2000, message = "description must be at most 2000 characters")
        @Pattern(regexp = "^(?s).*\\S.*$", message = "description must not be blank")
        String description,

        @NotBlank(message = "locationZone is required")
        @Size(max = 60, message = "locationZone must be at most 60 characters")
        String locationZone
) {
}
