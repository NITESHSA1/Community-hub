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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class VisitorSliceIntegrationTest {

    private static final String TEST_SECRET = "VisitorTestPass!2026";

    @Autowired
    private MockMvc mockMvc;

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
    private VisitorRepository visitorRepository;

    @Autowired
    private VisitorService visitorService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter loginRateLimiter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String suffix;
    private CommunityEntity community1;
    private CommunityEntity community2;
    private FlatEntity flatA;
    private FlatEntity flatB;
    private FlatEntity flatInactive;
    private FlatEntity flatOtherCommunity;
    private UserEntity guard1;
    private UserEntity guard2;
    private UserEntity residentA1;
    private UserEntity residentA2;
    private UserEntity residentB;
    private String guard1Email;
    private String guard2Email;
    private String residentA1Email;
    private String residentA2Email;
    private String residentBEmail;
    private String adminEmail;
    private String staffEmail;
    private String committeeEmail;

    private final List<Long> createdVisitorIds = new ArrayList<>();
    private final List<Long> createdUserFlatIds = new ArrayList<>();
    private final List<Long> createdUserIds = new ArrayList<>();
    private final List<Long> createdFlatIds = new ArrayList<>();
    private final List<Long> createdCommunityIds = new ArrayList<>();

    @BeforeEach
    void setUp() {
        loginRateLimiter.reset();
        suffix = UUID.randomUUID().toString().substring(0, 8);
        String hash = passwordEncoder.encode(TEST_SECRET);

        community1 = saveCommunity("VisComm1-" + suffix);
        community2 = saveCommunity("VisComm2-" + suffix);

        flatA = saveFlat(community1, "A", "101", 1, "OCCUPIED");
        flatB = saveFlat(community1, "B", "202", 2, "OCCUPIED");
        flatInactive = saveFlat(community1, "Z", "999", 9, "INACTIVE");
        flatOtherCommunity = saveFlat(community2, "A", "101", 1, "OCCUPIED");

        guard1Email = "guard1." + suffix + "@test.local";
        guard2Email = "guard2." + suffix + "@test.local";
        residentA1Email = "res.a1." + suffix + "@test.local";
        residentA2Email = "res.a2." + suffix + "@test.local";
        residentBEmail = "res.b." + suffix + "@test.local";
        adminEmail = "admin." + suffix + "@test.local";
        staffEmail = "staff." + suffix + "@test.local";
        committeeEmail = "committee." + suffix + "@test.local";

        guard1 = saveUser(community1, guard1Email, "Guard One", Role.GUARD, hash);
        guard2 = saveUser(community2, guard2Email, "Guard Two", Role.GUARD, hash);
        residentA1 = saveUser(community1, residentA1Email, "Resident A1", Role.RESIDENT, hash);
        residentA2 = saveUser(community1, residentA2Email, "Resident A2", Role.RESIDENT, hash);
        residentB = saveUser(community1, residentBEmail, "Resident B", Role.RESIDENT, hash);
        saveUser(community1, adminEmail, "Admin One", Role.ADMIN, hash);
        saveUser(community1, staffEmail, "Staff One", Role.STAFF, hash);
        saveUser(community1, committeeEmail, "Committee One", Role.COMMITTEE, hash);

        linkFlat(residentA1, flatA, OccupancyType.OWNER);
        linkFlat(residentA2, flatA, OccupancyType.TENANT);
        linkFlat(residentB, flatB, OccupancyType.OWNER);
    }

    @AfterEach
    void tearDown() {
        jdbcTemplate.update(
                "DELETE FROM idempotency_keys WHERE community_id IN (?, ?)",
                community1.getId(),
                community2.getId()
        );
        if (!createdVisitorIds.isEmpty()) {
            jdbcTemplate.update(
                    "DELETE FROM visitors WHERE community_id IN (?, ?)",
                    community1.getId(),
                    community2.getId()
            );
            createdVisitorIds.clear();
        }
        jdbcTemplate.update(
                "DELETE FROM notifications WHERE community_id IN (?, ?)",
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
    void guardListsOnlyOwnCommunityActiveFlatsAndOtherRolesAreForbidden() throws Exception {
        String guardToken = login(guard1Email);

        mockMvc.perform(get("/api/v1/flats")
                        .header("Authorization", "Bearer " + guardToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].label").value("A-101"))
                .andExpect(jsonPath("$[1].label").value("B-202"));

        for (String email : List.of(residentA1Email, adminEmail, staffEmail, committeeEmail)) {
            String token = login(email);
            mockMvc.perform(get("/api/v1/flats")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
        }

        mockMvc.perform(get("/api/v1/flats"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void guardRegistersVisitorWithValidationIdempotencyAndCommunityIsolation() throws Exception {
        String guard1Token = login(guard1Email);
        String guard2Token = login(guard2Email);

        // Blank / invalid payloads rejected
        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guard1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "   ", "purpose": "Delivery"}
                                """.formatted(flatA.getId())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        // Foreign community and inactive flats rejected with 404
        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guard1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Ravi", "purpose": "Guest"}
                                """.formatted(flatOtherCommunity.getId())))
                .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guard1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Ravi", "purpose": "Guest"}
                                """.formatted(flatInactive.getId())))
                .andExpect(status().isNotFound());

        // Non-guards cannot register visitors
        for (String email : List.of(residentA1Email, adminEmail, staffEmail, committeeEmail)) {
            String token = login(email);
            mockMvc.perform(post("/api/v1/visitors")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"flatId": %d, "visitorName": "Ravi", "purpose": "Guest"}
                                    """.formatted(flatA.getId())))
                    .andExpect(status().isForbidden());
        }

        // Idempotent registration
        String idemKey = "vis-idem-" + suffix;
        long firstId = registerVisitor(guard1Token, flatA.getId(), "Ravi Kumar", "Delivery", idemKey);
        long secondId = registerVisitor(guard1Token, flatA.getId(), "Ravi Kumar", "Delivery", idemKey);
        assertThat(secondId).isEqualTo(firstId);

        // Guard in another community cannot see or fetch it
        mockMvc.perform(get("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guard2Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));

        mockMvc.perform(get("/api/v1/visitors/{id}", firstId)
                        .header("Authorization", "Bearer " + guard2Token))
                .andExpect(status().isNotFound());
    }

    @Test
    void onlyResidentsOfTargetFlatCanViewAndDecideAndOtherFlatGets404() throws Exception {
        String guardToken = login(guard1Email);
        String resAToken = login(residentA1Email);
        String resBToken = login(residentBEmail);

        long visitorId = registerVisitor(guardToken, flatA.getId(), "Meera Guest", "Guest", null);

        // Resident A-101 sees it
        mockMvc.perform(get("/api/v1/visitors")
                        .header("Authorization", "Bearer " + resAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(visitorId))
                .andExpect(jsonPath("$.content[0].status").value("PENDING"))
                .andExpect(jsonPath("$.content[0].flatLabel").value("A-101"));

        // Resident B-202 gets empty list and 404 on direct GET and PATCH
        mockMvc.perform(get("/api/v1/visitors")
                        .header("Authorization", "Bearer " + resBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));

        mockMvc.perform(get("/api/v1/visitors/{id}", visitorId)
                        .header("Authorization", "Bearer " + resBToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));

        mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                        .header("Authorization", "Bearer " + resBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "REJECT"}
                                """))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));

        // Non-residents cannot decide
        for (String email : List.of(guard1Email, adminEmail, staffEmail, committeeEmail)) {
            String token = login(email);
            mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"decision": "APPROVE"}
                                    """))
                    .andExpect(status().isForbidden());
        }

        // Resident A-101 approves
        mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                        .header("Authorization", "Bearer " + resAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "APPROVE"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.decidedAt").isNotEmpty());

        // Second decision attempt by same flat fails with 409
        mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                        .header("Authorization", "Bearer " + resAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "REJECT"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("VISITOR_ALREADY_DECIDED"));
    }

    @Test
    void concurrentDecisionsByTwoResidentsOfSameFlatAllowExactlyOneWinner() throws Exception {
        String guardToken = login(guard1Email);
        String resA1Token = login(residentA1Email);
        String resA2Token = login(residentA2Email);

        long visitorId = registerVisitor(guardToken, flatA.getId(), "Race Visitor", "Delivery", null);

        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch go = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<MvcResult> f1 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                                .header("Authorization", "Bearer " + resA1Token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"decision": "APPROVE"}
                                        """))
                        .andReturn();
            });
            Future<MvcResult> f2 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                return mockMvc.perform(patch("/api/v1/visitors/{id}/decision", visitorId)
                                .header("Authorization", "Bearer " + resA2Token)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("""
                                        {"decision": "REJECT"}
                                        """))
                        .andReturn();
            });

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();

            MvcResult r1 = f1.get(10, TimeUnit.SECONDS);
            MvcResult r2 = f2.get(10, TimeUnit.SECONDS);

            List<Integer> statuses = List.of(
                    r1.getResponse().getStatus(),
                    r2.getResponse().getStatus()
            );
            assertThat(statuses).containsExactlyInAnyOrder(200, 409);

            MvcResult loser = r1.getResponse().getStatus() == 409 ? r1 : r2;
            JsonNode loserBody = objectMapper.readTree(loser.getResponse().getContentAsString());
            assertThat(loserBody.get("error").asText()).isEqualTo("VISITOR_ALREADY_DECIDED");

            VisitorEntity saved = visitorRepository.findById(visitorId).orElseThrow();
            assertThat(saved.getStatus()).isIn(VisitorStatus.APPROVED, VisitorStatus.REJECTED);
            assertThat(saved.getVersion()).isEqualTo(1);
            assertThat(saved.getDecidedAt()).isNotNull();
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void overdueRequestExpiresWithCallResidentHintAndCannotBeDecidedDuringPollGap() throws Exception {
        String guardToken = login(guard1Email);
        String resAToken = login(residentA1Email);

        // Visitor 1: overdue BEFORE scheduler sweep (tests poll-gap protection)
        long gapVisitorId = registerVisitor(guardToken, flatA.getId(), "Late Visitor", "Cab", null);
        Instant past = Instant.now().minus(30, ChronoUnit.SECONDS);
        jdbcTemplate.update("UPDATE visitors SET expires_at = ? WHERE id = ?", past, gapVisitorId);

        mockMvc.perform(patch("/api/v1/visitors/{id}/decision", gapVisitorId)
                        .header("Authorization", "Bearer " + resAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "APPROVE"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("VISITOR_EXPIRED"));

        // Sweep marks it EXPIRED_NO_REPLY with actionable hint
        int expiredCount = visitorService.expireOverdueVisitors();
        assertThat(expiredCount).isGreaterThanOrEqualTo(1);

        mockMvc.perform(get("/api/v1/visitors/{id}", gapVisitorId)
                        .header("Authorization", "Bearer " + guardToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("EXPIRED_NO_REPLY"))
                .andExpect(jsonPath("$.expiredAt").isNotEmpty())
                .andExpect(jsonPath("$.actionHint").value(VisitorDto.EXPIRED_CALL_RESIDENT_HINT));

        // Still cannot decide after sweep
        mockMvc.perform(patch("/api/v1/visitors/{id}/decision", gapVisitorId)
                        .header("Authorization", "Bearer " + resAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "APPROVE"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("VISITOR_EXPIRED"));
    }

    @Test
    void dbCheckConstraintRejectsInvalidVisitorStatus() {
        Instant now = Instant.now();
        assertThatThrownBy(() -> jdbcTemplate.update(
                """
                INSERT INTO visitors (
                    community_id, flat_id, visitor_name, purpose, status,
                    logged_by_guard_id, expires_at, version, created_at, updated_at
                ) VALUES (?, ?, 'X', 'Y', 'AUTO_APPROVED', ?, ?, 0, ?, ?)
                """,
                community1.getId(), flatA.getId(), guard1.getId(),
                now.plusSeconds(300), now, now
        ))
                .isInstanceOf(DataAccessException.class)
                .satisfies(ex -> assertThat(ex.getMessage()).containsIgnoringCase("chk_visitors_status"));
    }

    private long registerVisitor(
            String guardToken,
            Long flatId,
            String name,
            String purpose,
            String idempotencyKey
    ) throws Exception {
        var req = post("/api/v1/visitors")
                .header("Authorization", "Bearer " + guardToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {"flatId": %d, "visitorName": "%s", "purpose": "%s"}
                        """.formatted(flatId, name, purpose));
        if (idempotencyKey != null) {
            req.header("Idempotency-Key", idempotencyKey);
        }
        MvcResult result = mockMvc.perform(req)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.expiresAt").isNotEmpty())
                .andReturn();
        long id = objectMapper.readTree(result.getResponse().getContentAsString()).get("id").asLong();
        if (!createdVisitorIds.contains(id)) {
            createdVisitorIds.add(id);
        }
        return id;
    }

    private String login(String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email, TEST_SECRET)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("accessToken").asText();
    }

    private CommunityEntity saveCommunity(String name) {
        CommunityEntity c = new CommunityEntity();
        c.setName(name);
        c.setTimezone("UTC");
        CommunityEntity saved = communityRepository.saveAndFlush(c);
        createdCommunityIds.add(saved.getId());
        return saved;
    }

    private FlatEntity saveFlat(CommunityEntity c, String tower, String number, int floor, String status) {
        FlatEntity f = new FlatEntity();
        f.setCommunity(c);
        f.setTowerCode(tower);
        f.setFlatNumber(number);
        f.setFloorNumber(floor);
        f.setStatus(status);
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

    private void linkFlat(UserEntity user, FlatEntity flat, OccupancyType type) {
        UserFlatEntity uf = new UserFlatEntity();
        uf.setUser(user);
        uf.setFlat(flat);
        uf.setOccupancyType(type);
        uf.setPrimaryFlat(true);
        uf.setActive(true);
        UserFlatEntity saved = userFlatRepository.saveAndFlush(uf);
        createdUserFlatIds.add(saved.getId());
    }
}
