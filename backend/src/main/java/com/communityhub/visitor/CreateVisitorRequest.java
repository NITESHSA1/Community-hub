package com.communityhub.visitor;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateVisitorRequest(
        @NotNull(message = "must not be null")
        Long flatId,

        @NotBlank(message = "must not be blank")
        @Size(max = 120, message = "must be at most 120 characters")
        String visitorName,

        @NotBlank(message = "must not be blank")
        @Size(max = 120, message = "must be at most 120 characters")
        String purpose
) {
}
