package com.communityhub.visitor;

import jakarta.validation.constraints.NotNull;

public record VisitorDecisionRequest(
        @NotNull(message = "must not be null")
        VisitorDecision decision
) {
}
