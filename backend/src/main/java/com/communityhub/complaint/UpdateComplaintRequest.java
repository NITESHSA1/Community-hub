package com.communityhub.complaint;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record UpdateComplaintRequest(
        @NotNull(message = "category is required")
        ComplaintCategory category,

        @NotNull(message = "urgency is required")
        ComplaintUrgency urgency,

        @NotNull(message = "status is required")
        ComplaintStatus status,

        @Size(max = 2000, message = "resolutionNotes must be at most 2000 characters")
        @Pattern(regexp = "^(?s).*\\S.*$", message = "resolutionNotes must not be blank")
        String resolutionNotes,

        @NotNull(message = "version is required")
        @Min(value = 0, message = "version must be >= 0")
        Integer version
) {
}
