package com.communityhub.auth;

public record AuthenticatedUser(Long userId, Long communityId, String email, Role role) {
}
