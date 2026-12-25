package com.communityhub.auth;

import java.util.List;

public record UserSummaryDto(
        Long id,
        Long communityId,
        String email,
        String fullName,
        Role role,
        List<Long> flatIds,
        List<String> flatLabels
) {
}
