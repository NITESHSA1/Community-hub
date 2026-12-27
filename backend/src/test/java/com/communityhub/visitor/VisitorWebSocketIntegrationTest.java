package com.communityhub.visitor;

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
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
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

import javax.crypto.SecretKey;
import java.lang.reflect.Type;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class VisitorWebSocketIntegrationTest {

    private static final String TEST_SECRET = "WsTestPass!2026";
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
    private VisitorService visitorService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter loginRateLimiter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Value("${app.jwt.secret}")
    private String jwtSecret;

    @Value("${app.jwt.issuer}")
    private String jwtIssuer;

    @Value("${app.jwt.audience}")
    private String jwtAudience;

    private String suffix;
    private CommunityEntity community1;
    private CommunityEntity community2;
    private FlatEntity flatA;
    private FlatEntity flatB;
    private UserEntity residentA;
    private UserEntity residentB;
    private UserFlatEntity residentAFlatLink;
    private String guardEmail;
    private String residentAEmail;
    private String residentBEmail;

    private final List<StompSession> openSessions = new ArrayList<>();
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

        community1 = saveCommunity("WsComm1-" + suffix);
        community2 = saveCommunity("WsComm2-" + suffix);
        flatA = saveFlat(community1, "A", "101", 1);
        flatB = saveFlat(community1, "B", "202", 2);

        guardEmail = "ws.guard." + suffix + "@test.local";
        residentAEmail = "ws.resa." + suffix + "@test.local";
        residentBEmail = "ws.resb." + suffix + "@test.local";

        saveUser(community1, guardEmail, "WS Guard", Role.GUARD, hash);
        residentA = saveUser(community1, residentAEmail, "WS Resident A", Role.RESIDENT, hash);
        residentB = saveUser(community1, residentBEmail, "WS Resident B", Role.RESIDENT, hash);

        residentAFlatLink = linkFlat(residentA, flatA);
        linkFlat(residentB, flatB);
    }

    @AfterEach
    void tearDown() {
        for (StompSession s : openSessions) {
            if (s.isConnected()) {
                try {
                    s.disconnect();
                } catch (Exception ignored) {
                }
            }
        }
        openSessions.clear();

        jdbcTemplate.update(
                "DELETE FROM idempotency_keys WHERE community_id IN (?, ?)",
                community1.getId(),
                community2.getId()
        );
        jdbcTemplate.update(
                "DELETE FROM notifications WHERE community_id IN (?, ?)",
                community1.getId(),
                community2.getId()
        );
        jdbcTemplate.update(
                "DELETE FROM visitors WHERE community_id IN (?, ?)",
                community1.getId(),
                community2.getId()
        );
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
    void rejectsMissingInvalidExpiredAndQueryParamTokensOnConnect() {
        // Missing Authorization header
        assertThatThrownBy(() -> connectWithToken(null, ALLOWED_ORIGIN, wsUrl()))
                .isInstanceOf(Exception.class);

        // Malformed token
        assertThatThrownBy(() -> connectWithToken("not-a-jwt", ALLOWED_ORIGIN, wsUrl()))
                .isInstanceOf(Exception.class);

        // Wrong issuer token
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        String wrongIssuerToken = Jwts.builder()
                .issuer("wrong-issuer").audience().add(jwtAudience).and()
                .subject(String.valueOf(residentA.getId()))
                .claim("communityId", community1.getId())
                .claim("email", residentAEmail)
                .claim("role", "RESIDENT")
                .issuedAt(Date.from(Instant.now()))
                .expiration(Date.from(Instant.now().plusSeconds(3600)))
                .signWith(key).compact();
        assertThatThrownBy(() -> connectWithToken(wrongIssuerToken, ALLOWED_ORIGIN, wsUrl()))
                .isInstanceOf(Exception.class);

        // Expired token
        String expiredToken = Jwts.builder()
                .issuer(jwtIssuer).audience().add(jwtAudience).and()
                .subject(String.valueOf(residentA.getId()))
                .claim("communityId", community1.getId())
                .claim("email", residentAEmail)
                .claim("role", "RESIDENT")
                .issuedAt(Date.from(Instant.now().minusSeconds(120)))
                .expiration(Date.from(Instant.now().minusSeconds(10)))
                .signWith(key).compact();
        assertThatThrownBy(() -> connectWithToken(expiredToken, ALLOWED_ORIGIN, wsUrl()))
                .isInstanceOf(Exception.class);

        // Token in query string rejected on handshake
        String validToken = login(residentAEmail);
        assertThatThrownBy(() -> connectWithToken(validToken, ALLOWED_ORIGIN, wsUrl() + "?token=" + validToken))
                .isInstanceOf(Exception.class);

        // Disallowed origin rejected on handshake
        assertThatThrownBy(() -> connectWithToken(validToken, "https://evil.example", wsUrl()))
                .isInstanceOf(Exception.class);
    }

    @Test
    void enforcesStrictSubscriptionAccessAndBlocksClientSend() throws Exception {
        String resAToken = login(residentAEmail);
        String guardToken = login(guardEmail);

        // Resident A attempting unauthorized destinations must fail closed with STOMP ERROR
        for (String badDest : List.of(
                "/topic/flats/" + flatB.getId() + "/visitors",
                "/topic/flats/*/visitors",
                "/topic/flats/" + flatA.getId() + "/visitors/extra",
                "/topic/gates/" + community1.getId() + "/visitors",
                "/queue/anything"
        )) {
            CompletableFuture<String> errorFrame = new CompletableFuture<>();
            StompSession session = connectWithToken(resAToken, ALLOWED_ORIGIN, wsUrl(), errorFrame);
            session.subscribe(badDest, noopHandler());
            assertThat(errorFrame.get(3, TimeUnit.SECONDS))
                    .as("Expected ERROR frame for %s", badDest)
                    .isNotBlank();
        }

        // Guard attempting another community gate or any flat topic fails closed
        for (String badDest : List.of(
                "/topic/gates/" + community2.getId() + "/visitors",
                "/topic/flats/" + flatA.getId() + "/visitors"
        )) {
            CompletableFuture<String> errorFrame = new CompletableFuture<>();
            StompSession session = connectWithToken(guardToken, ALLOWED_ORIGIN, wsUrl(), errorFrame);
            session.subscribe(badDest, noopHandler());
            assertThat(errorFrame.get(3, TimeUnit.SECONDS))
                    .as("Expected ERROR frame for guard on %s", badDest)
                    .isNotBlank();
        }

        // Client SEND is blocked even on the caller's own authorized topic
        CompletableFuture<String> sendError = new CompletableFuture<>();
        StompSession guardSession = connectWithToken(guardToken, ALLOWED_ORIGIN, wsUrl(), sendError);
        BlockingQueue<VisitorEventDto> received = new LinkedBlockingQueue<>();
        guardSession.subscribe("/topic/gates/" + community1.getId() + "/visitors", queueHandler(received));
        Thread.sleep(150);

        guardSession.send("/topic/gates/" + community1.getId() + "/visitors", new VisitorEventDto(
                "forged", "visitor.approved", 1, Instant.now(), null
        ));
        assertThat(sendError.get(3, TimeUnit.SECONDS)).isNotBlank();
        assertThat(received.poll(300, TimeUnit.MILLISECONDS)).isNull();
        // Verify server actually severed the session after the rejected SEND
        long deadline = System.currentTimeMillis() + 2000;
        while (guardSession.isConnected() && System.currentTimeMillis() < deadline) {
            Thread.sleep(50);
        }
        assertThat(guardSession.isConnected()).isFalse();
    }

    @Test
    void deliversLiveEventsToAuthorizedFlatAndGuardOnlyAndDropsAfterFlatRemovalOrDeactivation() throws Exception {
        String guardToken = login(guardEmail);
        String resAToken = login(residentAEmail);
        String resBToken = login(residentBEmail);

        StompSession guardSession = connectWithToken(guardToken, ALLOWED_ORIGIN, wsUrl());
        StompSession resASession = connectWithToken(resAToken, ALLOWED_ORIGIN, wsUrl());
        StompSession resBSession = connectWithToken(resBToken, ALLOWED_ORIGIN, wsUrl());

        BlockingQueue<VisitorEventDto> guardEvents = new LinkedBlockingQueue<>();
        BlockingQueue<VisitorEventDto> resAEvents = new LinkedBlockingQueue<>();
        BlockingQueue<VisitorEventDto> resBEvents = new LinkedBlockingQueue<>();

        guardSession.subscribe("/topic/gates/" + community1.getId() + "/visitors", queueHandler(guardEvents));
        resASession.subscribe("/topic/flats/" + flatA.getId() + "/visitors", queueHandler(resAEvents));
        resBSession.subscribe("/topic/flats/" + flatB.getId() + "/visitors", queueHandler(resBEvents));
        Thread.sleep(200);

        // 1. Guard registers visitor for A-101 -> live push to Guard and Resident A (NOT Resident B)
        long visitorId = createVisitorViaRest(guardToken, flatA.getId(), "Live Guest", "Guest");

        VisitorEventDto g1 = guardEvents.poll(5, TimeUnit.SECONDS);
        VisitorEventDto a1 = resAEvents.poll(5, TimeUnit.SECONDS);
        assertThat(g1).isNotNull();
        assertThat(g1.eventType()).isEqualTo("visitor.requested");
        assertThat(g1.payload().id()).isEqualTo(visitorId);
        assertThat(g1.payload().status()).isEqualTo(VisitorStatus.PENDING);

        assertThat(a1).isNotNull();
        assertThat(a1.eventType()).isEqualTo("visitor.requested");
        assertThat(a1.payload().id()).isEqualTo(visitorId);
        assertThat(resBEvents.poll(300, TimeUnit.MILLISECONDS)).isNull();

        // 2. Resident A approves -> live push to Guard and Resident A
        decideVisitorViaRest(resAToken, visitorId, "APPROVE");

        VisitorEventDto g2 = guardEvents.poll(5, TimeUnit.SECONDS);
        VisitorEventDto a2 = resAEvents.poll(5, TimeUnit.SECONDS);
        assertThat(g2).isNotNull();
        assertThat(g2.eventType()).isEqualTo("visitor.approved");
        assertThat(g2.payload().status()).isEqualTo(VisitorStatus.APPROVED);
        assertThat(a2).isNotNull();
        assertThat(a2.eventType()).isEqualTo("visitor.approved");

        // 3. Expiry sweep pushes visitor.timeout with call-resident hint
        long expiringId = createVisitorViaRest(guardToken, flatA.getId(), "No Reply", "Delivery");
        assertThat(guardEvents.poll(5, TimeUnit.SECONDS)).isNotNull();
        assertThat(resAEvents.poll(5, TimeUnit.SECONDS)).isNotNull();

        jdbcTemplate.update(
                "UPDATE visitors SET expires_at = ? WHERE id = ?",
                Instant.now().minus(30, ChronoUnit.SECONDS),
                expiringId
        );
        visitorService.expireOverdueVisitors();

        VisitorEventDto gExp = guardEvents.poll(5, TimeUnit.SECONDS);
        assertThat(gExp).isNotNull();
        assertThat(gExp.eventType()).isEqualTo("visitor.timeout");
        assertThat(gExp.payload().status()).isEqualTo(VisitorStatus.EXPIRED_NO_REPLY);
        assertThat(gExp.payload().actionHint()).isEqualTo(VisitorDto.EXPIRED_CALL_RESIDENT_HINT);
        assertThat(resAEvents.poll(5, TimeUnit.SECONDS)).isNotNull();

        // 4. After Resident A is removed from flat A, open socket must stop receiving A-101 events
        residentAFlatLink.setActive(false);
        userFlatRepository.saveAndFlush(residentAFlatLink);

        long afterRemovalId = createVisitorViaRest(guardToken, flatA.getId(), "After Move Out", "Guest");
        VisitorEventDto gAfter = guardEvents.poll(5, TimeUnit.SECONDS);
        assertThat(gAfter).isNotNull();
        assertThat(gAfter.payload().id()).isEqualTo(afterRemovalId);
        assertThat(resAEvents.poll(500, TimeUnit.MILLISECONDS)).isNull();
    }

    private StompSession connectWithToken(String token, String origin, String url)
            throws ExecutionException, InterruptedException {
        return connectWithToken(token, origin, url, null);
    }

    private StompSession connectWithToken(
            String token,
            String origin,
            String url,
            CompletableFuture<String> errorFrameFuture
    ) throws ExecutionException, InterruptedException {
        StandardWebSocketClient wsClient = new StandardWebSocketClient();
        WebSocketStompClient stompClient = new WebSocketStompClient(wsClient);
        MappingJackson2MessageConverter converter = new MappingJackson2MessageConverter();
        converter.setObjectMapper(objectMapper);
        stompClient.setMessageConverter(converter);

        WebSocketHttpHeaders httpHeaders = new WebSocketHttpHeaders();
        if (origin != null) {
            httpHeaders.add(HttpHeaders.ORIGIN, origin);
        }

        StompHeaders connectHeaders = new StompHeaders();
        if (token != null) {
            connectHeaders.add(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        }

        StompSession session = stompClient.connectAsync(
                url,
                httpHeaders,
                connectHeaders,
                new StompSessionHandlerAdapter() {
                    @Override
                    public void handleException(
                            StompSession session,
                            StompCommand command,
                            StompHeaders headers,
                            byte[] payload,
                            Throwable exception
                    ) {
                        if (errorFrameFuture != null) {
                            errorFrameFuture.complete(
                                    headers.getFirst("message") != null
                                            ? headers.getFirst("message")
                                            : exception.getMessage()
                            );
                        }
                    }

                    @Override
                    public void handleTransportError(StompSession session, Throwable exception) {
                        if (errorFrameFuture != null && !errorFrameFuture.isDone()) {
                            errorFrameFuture.complete(
                                    exception.getMessage() != null ? exception.getMessage() : "transport error"
                            );
                        }
                    }
                }
        ).get();
        openSessions.add(session);
        return session;
    }

    private StompFrameHandler noopHandler() {
        return new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return VisitorEventDto.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
            }
        };
    }

    private StompFrameHandler queueHandler(BlockingQueue<VisitorEventDto> queue) {
        return new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return VisitorEventDto.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                if (payload instanceof VisitorEventDto dto) {
                    queue.offer(dto);
                }
            }
        };
    }

    private String wsUrl() {
        return "ws://127.0.0.1:" + port + "/ws";
    }

    private String login(String email) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<JsonNode> res = restTemplate.exchange(
                "http://127.0.0.1:" + port + "/api/v1/auth/login",
                HttpMethod.POST,
                new HttpEntity<>("{\"email\":\"" + email + "\",\"password\":\"" + TEST_SECRET + "\"}", headers),
                JsonNode.class
        );
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody().get("accessToken").asText();
    }

    private long createVisitorViaRest(String guardToken, Long flatId, String name, String purpose) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(guardToken);
        ResponseEntity<JsonNode> res = restTemplate.exchange(
                "http://127.0.0.1:" + port + "/api/v1/visitors",
                HttpMethod.POST,
                new HttpEntity<>(
                        "{\"flatId\":" + flatId + ",\"visitorName\":\"" + name + "\",\"purpose\":\"" + purpose + "\"}",
                        headers
                ),
                JsonNode.class
        );
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return res.getBody().get("id").asLong();
    }

    private void decideVisitorViaRest(String residentToken, long visitorId, String decision) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(residentToken);
        ResponseEntity<JsonNode> res = restTemplate.exchange(
                "http://127.0.0.1:" + port + "/api/v1/visitors/" + visitorId + "/decision",
                HttpMethod.PATCH,
                new HttpEntity<>("{\"decision\":\"" + decision + "\"}", headers),
                JsonNode.class
        );
        assertThat(res.getStatusCode().value()).isEqualTo(200);
    }

    private CommunityEntity saveCommunity(String name) {
        CommunityEntity c = new CommunityEntity();
        c.setName(name);
        c.setTimezone("UTC");
        CommunityEntity saved = communityRepository.saveAndFlush(c);
        createdCommunityIds.add(saved.getId());
        return saved;
    }

    private FlatEntity saveFlat(CommunityEntity c, String tower, String number, int floor) {
        FlatEntity f = new FlatEntity();
        f.setCommunity(c);
        f.setTowerCode(tower);
        f.setFlatNumber(number);
        f.setFloorNumber(floor);
        f.setStatus("OCCUPIED");
        FlatEntity saved = flatRepository.saveAndFlush(f);
        createdFlatIds.add(saved.getId());
        return saved;
    }

    private UserEntity saveUser(CommunityEntity c, String email, String name, Role role, String hash) {
        UserEntity u = new UserEntity();
        u.setCommunity(c);
        u.setEmail(email);
        u.setFullName(name);
        u.setRole(role);
        u.setPasswordHash(hash);
        u.setActive(true);
        UserEntity saved = userRepository.saveAndFlush(u);
        createdUserIds.add(saved.getId());
        return saved;
    }

    private UserFlatEntity linkFlat(UserEntity user, FlatEntity flat) {
        UserFlatEntity uf = new UserFlatEntity();
        uf.setUser(user);
        uf.setFlat(flat);
        uf.setOccupancyType(OccupancyType.OWNER);
        uf.setPrimaryFlat(true);
        uf.setActive(true);
        UserFlatEntity saved = userFlatRepository.saveAndFlush(uf);
        createdUserFlatIds.add(saved.getId());
        return saved;
    }
}
