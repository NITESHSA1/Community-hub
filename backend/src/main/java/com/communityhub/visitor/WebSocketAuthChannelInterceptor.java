package com.communityhub.visitor;

import com.communityhub.auth.AuthService;
import com.communityhub.auth.AuthenticatedUser;
import com.communityhub.auth.JwtService;
import com.communityhub.auth.Role;
import com.communityhub.flat.FlatMembershipService;
import io.jsonwebtoken.JwtException;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessageType;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.messaging.SessionDisconnectEvent;

import java.security.Principal;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class WebSocketAuthChannelInterceptor {

    static final Pattern FLAT_TOPIC_PATTERN = Pattern.compile("^/topic/flats/([1-9][0-9]*)/visitors$");
    static final Pattern GATE_TOPIC_PATTERN = Pattern.compile("^/topic/gates/([1-9][0-9]*)/visitors$");
    static final Pattern USER_NOTIFICATIONS_TOPIC_PATTERN =
            Pattern.compile("^/topic/users/([1-9][0-9]*)/notifications$");

    private final JwtService jwtService;
    private final AuthService authService;
    private final FlatMembershipService flatMembershipService;
    private final Clock clock;
    private final Map<String, WebSocketAuthPrincipal> sessionPrincipals = new ConcurrentHashMap<>();

    public WebSocketAuthChannelInterceptor(
            JwtService jwtService,
            AuthService authService,
            FlatMembershipService flatMembershipService,
            Clock clock
    ) {
        this.jwtService = jwtService;
        this.authService = authService;
        this.flatMembershipService = flatMembershipService;
        this.clock = clock;
    }

    public ChannelInterceptor inbound() {
        return new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null) {
                    throw new MessageDeliveryException("Invalid STOMP frame");
                }

                StompCommand command = accessor.getCommand();
                if (command == null) {
                    if (accessor.getMessageType() == SimpMessageType.HEARTBEAT) {
                        return message;
                    }
                    throw new MessageDeliveryException("Unsupported WebSocket frame");
                }

                return switch (command) {
                    case CONNECT -> handleConnect(accessor, message);
                    case SEND -> throw new MessageDeliveryException("Client SEND is not permitted");
                    case SUBSCRIBE -> handleSubscribe(accessor, message);
                    case UNSUBSCRIBE -> message;
                    case DISCONNECT -> {
                        String sessionId = accessor.getSessionId();
                        if (sessionId != null) {
                            sessionPrincipals.remove(sessionId);
                        }
                        yield message;
                    }
                    default -> {
                        resolveAuthorizedActiveUser(accessor.getUser());
                        yield message;
                    }
                };
            }
        };
    }

    public ChannelInterceptor outbound() {
        return new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                SimpMessageType messageType = SimpMessageHeaderAccessor.getMessageType(message.getHeaders());
                if (messageType != SimpMessageType.MESSAGE) {
                    return message;
                }

                String sessionId = SimpMessageHeaderAccessor.getSessionId(message.getHeaders());
                WebSocketAuthPrincipal wsPrincipal = null;
                if (sessionId != null) {
                    wsPrincipal = sessionPrincipals.get(sessionId);
                }
                if (wsPrincipal == null) {
                    Principal headerUser = SimpMessageHeaderAccessor.getUser(message.getHeaders());
                    if (headerUser instanceof WebSocketAuthPrincipal p) {
                        wsPrincipal = p;
                    }
                }
                String destination = SimpMessageHeaderAccessor.getDestination(message.getHeaders());
                if (wsPrincipal == null || !wsPrincipal.tokenExpiresAt().isAfter(Instant.now(clock))) {
                    if (sessionId != null) {
                        sessionPrincipals.remove(sessionId);
                    }
                    return null;
                }

                Optional<AuthenticatedUser> activeOpt = authService.resolveActivePrincipal(
                        wsPrincipal.user().userId(),
                        wsPrincipal.user().communityId()
                );
                if (activeOpt.isEmpty() || !isAuthorizedForDestination(activeOpt.get(), destination)) {
                    return null;
                }
                return message;
            }
        };
    }

    @EventListener
    public void onSessionDisconnect(SessionDisconnectEvent event) {
        if (event.getSessionId() != null) {
            sessionPrincipals.remove(event.getSessionId());
        }
    }

    private Message<?> handleConnect(StompHeaderAccessor accessor, Message<?> message) {
        List<String> authHeaders = accessor.getNativeHeader("Authorization");
        if (authHeaders == null || authHeaders.size() != 1) {
            throw new MessageDeliveryException("Missing or invalid Authorization header");
        }
        String raw = authHeaders.get(0);
        if (raw == null || !raw.startsWith("Bearer ")) {
            throw new MessageDeliveryException("Authorization header must use Bearer scheme");
        }
        String token = raw.substring(7).trim();
        if (token.isEmpty()) {
            throw new MessageDeliveryException("Empty bearer token");
        }

        JwtService.ParsedToken parsed;
        try {
            parsed = jwtService.parseTokenWithExpiry(token);
        } catch (JwtException | IllegalArgumentException ex) {
            throw new MessageDeliveryException("Invalid or expired token");
        }

        if (!parsed.expiresAt().isAfter(Instant.now(clock))) {
            throw new MessageDeliveryException("Token has expired");
        }

        AuthenticatedUser active = authService.resolveActivePrincipal(
                        parsed.user().userId(),
                        parsed.user().communityId()
                )
                .orElseThrow(() -> new MessageDeliveryException("Account is not active"));

        WebSocketAuthPrincipal wsPrincipal = new WebSocketAuthPrincipal(active, parsed.expiresAt());
        accessor.setUser(wsPrincipal);
        if (accessor.getSessionId() != null) {
            sessionPrincipals.put(accessor.getSessionId(), wsPrincipal);
        }
        return message;
    }

    private Message<?> handleSubscribe(StompHeaderAccessor accessor, Message<?> message) {
        AuthenticatedUser active = resolveAuthorizedActiveUser(accessor.getUser());
        String destination = accessor.getDestination();
        if (!isAuthorizedForDestination(active, destination)) {
            throw new MessageDeliveryException("Subscription destination not permitted");
        }
        return message;
    }

    private AuthenticatedUser resolveAuthorizedActiveUser(Principal principal) {
        if (!(principal instanceof WebSocketAuthPrincipal wsPrincipal)) {
            throw new MessageDeliveryException("Authentication is required");
        }
        if (!wsPrincipal.tokenExpiresAt().isAfter(Instant.now(clock))) {
            throw new MessageDeliveryException("Session token has expired");
        }
        return authService.resolveActivePrincipal(
                        wsPrincipal.user().userId(),
                        wsPrincipal.user().communityId()
                )
                .orElseThrow(() -> new MessageDeliveryException("Account is not active"));
    }

    boolean isAuthorizedForDestination(AuthenticatedUser user, String destination) {
        if (destination == null || destination.isEmpty()) {
            return false;
        }
        if (destination.contains("*") || destination.contains("#")) {
            return false;
        }

        Matcher flatMatcher = FLAT_TOPIC_PATTERN.matcher(destination);
        if (flatMatcher.matches()) {
            if (user.role() != Role.RESIDENT) {
                return false;
            }
            Long flatId = parsePositiveLong(flatMatcher.group(1));
            if (flatId == null) {
                return false;
            }
            return flatMembershipService.getActiveFlatIdsForUser(user.userId(), user.communityId())
                    .contains(flatId);
        }

        Matcher gateMatcher = GATE_TOPIC_PATTERN.matcher(destination);
        if (gateMatcher.matches()) {
            if (user.role() != Role.GUARD) {
                return false;
            }
            Long communityId = parsePositiveLong(gateMatcher.group(1));
            return communityId != null && Objects.equals(communityId, user.communityId());
        }

        Matcher notificationMatcher = USER_NOTIFICATIONS_TOPIC_PATTERN.matcher(destination);
        if (notificationMatcher.matches()) {
            Long targetUserId = parsePositiveLong(notificationMatcher.group(1));
            return targetUserId != null && Objects.equals(targetUserId, user.userId());
        }

        return false;
    }

    private Long parsePositiveLong(String value) {
        try {
            long parsed = Long.parseLong(value);
            return parsed > 0 ? parsed : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}
