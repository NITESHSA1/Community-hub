package com.communityhub.announcement;

import com.communityhub.auth.LoginRateLimiter;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.auth.UserRepository;
import com.communityhub.community.CommunityEntity;
import com.communityhub.community.CommunityRepository;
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

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AnnouncementSliceIntegrationTest {

    private static final String TEST_SECRET = "AnnTestPass!2026";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CommunityRepository communityRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter loginRateLimiter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String suffix;
    private CommunityEntity community1;
    private CommunityEntity community2;
    private UserEntity admin1;
    private String admin1Email;
    private String resident1Email;
    private String guard1Email;
    private String staff1Email;
    private String committee1Email;
    private String resident2Email;

    private final List<Long> createdUserIds = new ArrayList<>();
    private final List<Long> createdCommunityIds = new ArrayList<>();

    @BeforeEach
    void setUp() {
        loginRateLimiter.reset();
        suffix = UUID.randomUUID().toString().substring(0, 8);
        String hash = passwordEncoder.encode(TEST_SECRET);

        community1 = saveCommunity("Ann One " + suffix);
        community2 = saveCommunity("Ann Two " + suffix);

        admin1Email = "admin1." + suffix + "@test.local";
        resident1Email = "res1." + suffix + "@test.local";
        guard1Email = "guard1." + suffix + "@test.local";
        staff1Email = "staff1." + suffix + "@test.local";
        committee1Email = "comm1." + suffix + "@test.local";
        resident2Email = "res2." + suffix + "@test.local";

        admin1 = saveUser(community1, admin1Email, "Demo Admin", Role.ADMIN, hash);
        saveUser(community1, resident1Email, "Resident One", Role.RESIDENT, hash);
        saveUser(community1, guard1Email, "Guard One", Role.GUARD, hash);
        saveUser(community1, staff1Email, "Staff One", Role.STAFF, hash);
        saveUser(community1, committee1Email, "Committee One", Role.COMMITTEE, hash);
        saveUser(community2, resident2Email, "Resident Two", Role.RESIDENT, hash);
    }

    @AfterEach
    void tearDown() {
        for (Long cid : List.of(community1.getId(), community2.getId())) {
            jdbcTemplate.update("DELETE FROM idempotency_keys WHERE community_id = ?", cid);
            jdbcTemplate.update("DELETE FROM announcements WHERE community_id = ?", cid);
        }
        createdUserIds.forEach(id -> userRepository.deleteById(id));
        createdCommunityIds.forEach(id -> communityRepository.deleteById(id));
        createdUserIds.clear();
        createdCommunityIds.clear();
    }

    @Test
    void adminPostsWithValidationIdempotencyAndOnlyAdminResidentGuardCanRead() throws Exception {
        String adminToken = login(admin1Email);
        String residentToken = login(resident1Email);
        String guardToken = login(guard1Email);
        String staffToken = login(staff1Email);
        String committeeToken = login(committee1Email);
        String otherCommunityResidentToken = login(resident2Email);

        // Blank fields rejected
        mockMvc.perform(post("/api/v1/announcements")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"   ","body":"Valid body","category":"GENERAL"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        // Non-admin roles cannot post
        for (String token : List.of(residentToken, guardToken, staffToken, committeeToken)) {
            mockMvc.perform(post("/api/v1/announcements")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"title":"Unauthorized","body":"Nope","category":"GENERAL"}
                                    """))
                    .andExpect(status().isForbidden());
        }

        // Idempotent post for emergency announcement
        String idemKey = "ann-" + suffix;
        MvcResult r1 = mockMvc.perform(post("/api/v1/announcements")
                        .header("Authorization", "Bearer " + adminToken)
                        .header("Idempotency-Key", idemKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Water tank cleaning","body":"No water from 9 AM to 12 PM.","category":"EMERGENCY"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.category").value("EMERGENCY"))
                .andExpect(jsonPath("$.postedByName").value("Demo Admin"))
                .andReturn();
        long emergencyId = objectMapper.readTree(r1.getResponse().getContentAsString()).get("id").asLong();

        MvcResult r2 = mockMvc.perform(post("/api/v1/announcements")
                        .header("Authorization", "Bearer " + adminToken)
                        .header("Idempotency-Key", idemKey)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Water tank cleaning","body":"No water from 9 AM to 12 PM.","category":"EMERGENCY"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        assertThat(objectMapper.readTree(r2.getResponse().getContentAsString()).get("id").asLong())
                .isEqualTo(emergencyId);

        // Backdate emergency announcement, then post a newer GENERAL notice
        jdbcTemplate.update(
                "UPDATE announcements SET created_at = ? WHERE id = ?",
                Timestamp.from(Instant.now().minus(2, ChronoUnit.DAYS)),
                emergencyId
        );

        mockMvc.perform(post("/api/v1/announcements")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Monthly meeting","body":"Sunday at 6 PM in clubhouse.","category":"GENERAL"}
                                """))
                .andExpect(status().isCreated());

        // ADMIN, RESIDENT, and GUARD see EMERGENCY pinned first
        for (String token : List.of(adminToken, residentToken, guardToken)) {
            mockMvc.perform(get("/api/v1/announcements")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.content.length()").value(2))
                    .andExpect(jsonPath("$.content[0].category").value("EMERGENCY"))
                    .andExpect(jsonPath("$.content[0].title").value("Water tank cleaning"))
                    .andExpect(jsonPath("$.content[1].category").value("GENERAL"));
        }

        // STAFF and COMMITTEE cannot read announcements
        mockMvc.perform(get("/api/v1/announcements")
                        .header("Authorization", "Bearer " + staffToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/announcements")
                        .header("Authorization", "Bearer " + committeeToken))
                .andExpect(status().isForbidden());

        // Other community sees 0 announcements
        mockMvc.perform(get("/api/v1/announcements")
                        .header("Authorization", "Bearer " + otherCommunityResidentToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(0));
    }

    @Test
    void dbConstraintRejectsInvalidAnnouncementCategory() {
        assertThatThrownBy(() -> jdbcTemplate.update(
                """
                INSERT INTO announcements (community_id, created_by_user_id, title, body, category, created_at, updated_at)
                VALUES (?, ?, 'Bad', 'Body', 'INVALID_CAT', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """,
                community1.getId(),
                admin1.getId()
        )).isInstanceOf(DataAccessException.class);
    }

    private String login(String email) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email": "%s", "password": "%s"}
                                """.formatted(email, TEST_SECRET)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("accessToken").asText();
    }

    private CommunityEntity saveCommunity(String name) {
        CommunityEntity c = new CommunityEntity();
        c.setName(name);
        c.setTimezone("UTC");
        CommunityEntity saved = communityRepository.saveAndFlush(c);
        createdCommunityIds.add(saved.getId());
        return saved;
    }

    private UserEntity saveUser(CommunityEntity community, String email, String name, Role role, String hash) {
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
}
