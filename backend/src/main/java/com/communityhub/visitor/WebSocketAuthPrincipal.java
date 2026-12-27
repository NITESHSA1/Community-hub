package com.communityhub.visitor;

import com.communityhub.auth.AuthenticatedUser;

import java.security.Principal;
import java.time.Instant;

public record WebSocketAuthPrincipal(AuthenticatedUser user, Instant tokenExpiresAt) implements Principal {
    @Override
    public String getName() {
        return String.valueOf(user.userId());
    }
}
