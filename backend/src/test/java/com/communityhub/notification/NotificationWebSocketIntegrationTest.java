package com.communityhub.notification;

import com.communityhub.auth.LoginRateLimiter;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.auth.UserRepository;
import com.communityhub.community.CommunityEntity;
import com.communityhub.community.CommunityRepository;
import com.communityhub.flat.FlatEntity;
import com.communityhub.flat.FlatRepository;
import com.communityhub.flat.OccupancyType;
import com.communityhub.flat.UserFlatEntity;
import com.communityhub.flat.UserFlatRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;

import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class NotificationWebSocketIntegrationTest {

    private static final String TEST_SECRET = "NotifWsTest!2026";
    private static final String ALLOWED_ORIGIN = "http://localhost:5173";

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CommunityRepository communityRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private FlatRepository flatRepository;

    @Autowired
    private UserFlatRepository userFlatRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter loginRateLimiter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String suffix;
    private CommunityEntity community;
    private FlatEntity flatA;
    private FlatEntity flatB;
    private UserEntity admin;
    private UserEntity residentA;
    private UserEntity residentB;
    private UserEntity guard;
    private String adminEmail;
    private String residentAEmail;
    private String residentBEmail;
    private String guardEmail;

    private final List<WebSocketStompClient> clients = new ArrayList<>();
    private final List<Long> createdUserFlatIds = new ArrayList<>();
    private final List<Long> createdUserIds = new ArrayList<>();
    private final List<Long> createdFlatIds = new ArrayList<>();
    private final List<Long> createdCommunityIds = new ArrayList<>();

    @BeforeEach
    void setUp() {
        restTemplate.getRestTemplate().setRequestFactory(new JdkClientHttpRequestFactory());
        loginRateLimiter.reset();
        suffix = UUID.randomUUID().toString().substring(0, 8);
        String hash = passwordEncoder.encode(TEST_SECRET);

        community = new CommunityEntity();
        community.setName("NotifWS " + suffix);
        community.setTimezone("UTC");
        community = communityRepository.saveAndFlush(community);
        createdCommunityIds.add(community.getId());

        flatA = saveFlat("A", "101", 1);
        flatB = saveFlat("B", "202", 2);

        adminEmail = "admin." + suffix + "@test.local";
        residentAEmail = "resa." + suffix + "@test.local";
        residentBEmail = "resb." + suffix + "@test.local";
        guardEmail = "guard." + suffix + "@test.local";

        admin = saveUser(adminEmail, "Admin", Role.ADMIN, hash);
        residentA = saveUser(residentAEmail, "Resident A", Role.RESIDENT, hash);
        residentB = saveUser(residentBEmail, "Resident B", Role.RESIDENT, hash);
        guard = saveUser(guardEmail, "Guard", Role.GUARD, hash);

        linkFlat(residentA, flatA);
        linkFlat(residentB, flatB);
    }

    @AfterEach
    void tearDown() {
        clients.forEach(c -> {
            try {
                c.stop();
            } catch (Exception ignored) {
            }
        });
        clients.clear();

        jdbcTemplate.update("DELETE FROM notifications WHERE community_id = ?", community.getId());
        jdbcTemplate.update("DELETE FROM idempotency_keys WHERE community_id = ?", community.getId());
        jdbcTemplate.update("DELETE FROM visitors WHERE community_id = ?", community.getId());
        jdbcTemplate.update("DELETE FROM complaints WHERE community_id = ?", community.getId());
        createdUserFlatIds.forEach(id -> userFlatRepository.deleteById(id));
        createdUserIds.forEach(id -> userRepository.deleteById(id));
        createdFlatIds.forEach(id -> flatRepository.deleteById(id));
        createdCommunityIds.forEach(id -> communityRepository.deleteById(id));
        createdUserFlatIds.clear();
        createdUserIds.clear();
        createdFlatIds.clear();
        createdCommunityIds.clear();
    }

    @Test
    void deliversLiveNotificationsToOwnUserOnlyAndRejectsForeignOrWildcardSubscriptionsAndClientSend() throws Exception {
        String adminToken = login(adminEmail);
        String residentAToken = login(residentAEmail);
        String residentBToken = login(residentBEmail);
        String guardToken = login(guardEmail);

        BlockingQueue<JsonNode> adminQueue = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> residentAQueue = new LinkedBlockingQueue<>();
        BlockingQueue<JsonNode> residentBQueue = new LinkedBlockingQueue<>();

        StompSession adminSession = connect(adminToken).session();
        StompSession residentASession = connect(residentAToken).session();
        StompSession residentBSession = connect(residentBToken).session();

        subscribe(adminSession, "/topic/users/" + admin.getId() + "/notifications", adminQueue);
        subscribe(residentASession, "/topic/users/" + residentA.getId() + "/notifications", residentAQueue);
        subscribe(residentBSession, "/topic/users/" + residentB.getId() + "/notifications", residentBQueue);

        // Resident B cannot subscribe to Resident A's notifications or wildcards
        assertSubscriptionRejected(residentBToken, "/topic/users/" + residentA.getId() + "/notifications");
        assertSubscriptionRejected(residentBToken, "/topic/users/*/notifications");
        assertSubscriptionRejected(residentBToken, "/topic/users/0/notifications");
        assertSubscriptionRejected(residentBToken, "/topic/users/" + residentB.getId() + "/notifications/extra");

        // Client SEND is rejected
        assertSendRejected(residentBToken, "/topic/users/" + residentA.getId() + "/notifications");

        // Resident A creates complaint -> Admin receives live COMPLAINT_CREATED
        ResponseEntity<JsonNode> createdComplaint = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/complaints",
                HttpMethod.POST,
                jsonEntity(residentAToken, """
                        {"title":"Lift stuck","locationZone":"Tower A","category":"LIFT_ELEVATOR","urgency":"HIGH"}
                        """),
                JsonNode.class
        );
        assertThat(createdComplaint.getStatusCode().value()).isEqualTo(201);
        long complaintId = createdComplaint.getBody().get("id").asLong();
        int version = createdComplaint.getBody().get("version").asInt();

        JsonNode adminEvent = adminQueue.poll(5, TimeUnit.SECONDS);
        assertThat(adminEvent).isNotNull();
        assertThat(adminEvent.get("eventType").asText()).isEqualTo("notification.created");
        assertThat(adminEvent.get("unreadCount").asLong()).isEqualTo(1L);
        assertThat(adminEvent.get("notification").get("type").asText()).isEqualTo("COMPLAINT_CREATED");
        assertThat(adminEvent.get("notification").get("referenceId").asLong()).isEqualTo(complaintId);

        // Admin changes status -> Resident A receives live COMPLAINT_STATUS_CHANGED; Resident B gets nothing
        ResponseEntity<JsonNode> updated = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/complaints/" + complaintId,
                HttpMethod.PATCH,
                jsonEntity(adminToken, """
                        {"category":"LIFT_ELEVATOR","urgency":"HIGH","status":"IN_PROGRESS","version":%d}
                        """.formatted(version)),
                JsonNode.class
        );
        assertThat(updated.getStatusCode().value()).isEqualTo(200);

        JsonNode residentAEvent = residentAQueue.poll(5, TimeUnit.SECONDS);
        assertThat(residentAEvent).isNotNull();
        assertThat(residentAEvent.get("unreadCount").asLong()).isEqualTo(1L);
        assertThat(residentAEvent.get("notification").get("type").asText()).isEqualTo("COMPLAINT_STATUS_CHANGED");
        assertThat(residentBQueue.poll(300, TimeUnit.MILLISECONDS)).isNull();

        // Guard logs visitor for Flat A -> Resident A receives VISITOR_REQUESTED (unreadCount=2); Resident B gets nothing
        ResponseEntity<JsonNode> visitor = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/visitors",
                HttpMethod.POST,
                jsonEntity(guardToken, """
                        {"flatId":%d,"visitorName":"Courier","purpose":"Delivery"}
                        """.formatted(flatA.getId())),
                JsonNode.class
        );
        assertThat(visitor.getStatusCode().value()).isEqualTo(201);

        JsonNode visitorNotif = residentAQueue.poll(5, TimeUnit.SECONDS);
        assertThat(visitorNotif).isNotNull();
        assertThat(visitorNotif.get("unreadCount").asLong()).isEqualTo(2L);
        assertThat(visitorNotif.get("notification").get("type").asText()).isEqualTo("VISITOR_REQUESTED");
        assertThat(residentBQueue.poll(300, TimeUnit.MILLISECONDS)).isNull();

        // Deactivated user stops receiving outbound notifications on already-open socket
        residentA.setActive(false);
        userRepository.saveAndFlush(residentA);

        // Reactivate impossible scenario check: create direct notification via admin? Just trigger another visitor
        ResponseEntity<JsonNode> visitor2 = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/visitors",
                HttpMethod.POST,
                jsonEntity(guardToken, """
                        {"flatId":%d,"visitorName":"Late Guest","purpose":"Guest"}
                        """.formatted(flatA.getId())),
                JsonNode.class
        );
        assertThat(visitor2.getStatusCode().value()).isEqualTo(201);
        assertThat(residentAQueue.poll(400, TimeUnit.MILLISECONDS)).isNull();
    }

    private void assertSubscriptionRejected(String token, String destination) throws Exception {
        SessionHolder holder = connect(token);
        holder.session().subscribe(destination, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return JsonNode.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
            }
        });
        String errorMessage = holder.errorFuture().get(5, TimeUnit.SECONDS);
        assertThat(errorMessage).isNotBlank();
    }

    private void assertSendRejected(String token, String destination) throws Exception {
        SessionHolder holder = connect(token);
        holder.session().send(destination, "{\"forged\":true}");
        String errorMessage = holder.errorFuture().get(5, TimeUnit.SECONDS);
        assertThat(errorMessage).isNotBlank();
    }

    private SessionHolder connect(String token) throws Exception {
        WebSocketStompClient client = new WebSocketStompClient(new StandardWebSocketClient());
        client.setMessageConverter(new MappingJackson2MessageConverter());
        clients.add(client);

        CompletableFuture<String> errorFuture = new CompletableFuture<>();
        WebSocketHttpHeaders wsHeaders = new WebSocketHttpHeaders();
        wsHeaders.add("Origin", ALLOWED_ORIGIN);

        StompHeaders stompHeaders = new StompHeaders();
        stompHeaders.add("Authorization", "Bearer " + token);

        StompSession session = client.connectAsync(
                "ws://localhost:" + port + "/ws",
                wsHeaders,
                stompHeaders,
                new StompSessionHandlerAdapter() {
                    @Override
                    public void handleException(
                            StompSession session,
                            StompCommand command,
                            StompHeaders headers,
                            byte[] payload,
                            Throwable exception
                    ) {
                        errorFuture.complete(exception.getMessage() != null ? exception.getMessage() : "error");
                    }

                    @Override
                    public void handleTransportError(StompSession session, Throwable exception) {
                        errorFuture.complete(exception.getMessage() != null ? exception.getMessage() : "transport-error");
                    }
                }
        ).get(5, TimeUnit.SECONDS);

        return new SessionHolder(session, errorFuture);
    }

    private void subscribe(StompSession session, String destination, BlockingQueue<JsonNode> queue) {
        session.subscribe(destination, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return JsonNode.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                if (payload instanceof JsonNode node) {
                    queue.add(node);
                }
            }
        });
    }

    private HttpEntity<String> jsonEntity(String token, String body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return new HttpEntity<>(body, headers);
    }

    private String login(String email) {
        ResponseEntity<JsonNode> res = restTemplate.exchange(
                "http://localhost:" + port + "/api/v1/auth/login",
                HttpMethod.POST,
                jsonEntity(null, """
                        {"email":"%s","password":"%s"}
                        """.formatted(email, TEST_SECRET)),
                JsonNode.class
        );
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody().get("accessToken").asText();
    }

    private FlatEntity saveFlat(String tower, String number, int floor) {
        FlatEntity f = new FlatEntity();
        f.setCommunity(community);
        f.setTowerCode(tower);
        f.setFlatNumber(number);
        f.setFloorNumber(floor);
        f.setStatus("OCCUPIED");
        FlatEntity saved = flatRepository.saveAndFlush(f);
        createdFlatIds.add(saved.getId());
        return saved;
    }

    private UserEntity saveUser(String email, String name, Role role, String hash) {
        UserEntity u = new UserEntity();
        u.setCommunity(community);
        u.setEmail(email);
        u.setFullName(name);
        u.setRole(role);
        u.setPasswordHash(hash);
        u.setActive(true);
        UserEntity saved = userRepository.saveAndFlush(u);
        createdUserIds.add(saved.getId());
        return saved;
    }

    private void linkFlat(UserEntity user, FlatEntity flat) {
        UserFlatEntity link = new UserFlatEntity();
        link.setUser(user);
        link.setFlat(flat);
        link.setOccupancyType(OccupancyType.OWNER);
        link.setPrimaryFlat(true);
        link.setActive(true);
        createdUserFlatIds.add(userFlatRepository.saveAndFlush(link).getId());
    }

    private record SessionHolder(StompSession session, CompletableFuture<String> errorFuture) {
    }
}
