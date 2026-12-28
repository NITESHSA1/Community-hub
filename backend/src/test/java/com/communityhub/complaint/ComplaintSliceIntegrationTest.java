package com.communityhub.complaint;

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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ComplaintSliceIntegrationTest {

    private static final String TEST_SECRET = "UnitTestPass!2026";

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
    private ComplaintRepository complaintRepository;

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
    private FlatEntity flatC;
    private ComplaintEntity complaintA;
    private ComplaintEntity complaintB;
    private ComplaintEntity complaintOtherCommunity;

    @BeforeEach
    void setUp() {
        loginRateLimiter.reset();
        suffix = UUID.randomUUID().toString().substring(0, 8);
        String hash = passwordEncoder.encode(TEST_SECRET);

        community1 = saveCommunity("Community One " + suffix);
        community2 = saveCommunity("Community Two " + suffix);

        flatA = saveFlat(community1, "A", "101", 1);
        flatB = saveFlat(community1, "B", "202", 2);
        flatC = saveFlat(community1, "C", "303", 3);
        FlatEntity flatOther = saveFlat(community2, "A", "101", 1); // same tower/number allowed in other community

        saveUser(community1, email("admin"), "Test Admin", Role.ADMIN, hash, true);
        UserEntity residentA = saveUser(community1, email("res.a"), "Resident A", Role.RESIDENT, hash, true);
        UserEntity residentB = saveUser(community1, email("res.b"), "Resident B", Role.RESIDENT, hash, true);
        UserEntity residentMulti = saveUser(community1, email("res.multi"), "Resident Multi", Role.RESIDENT, hash, true);
        saveUser(community1, email("res.none"), "Resident No Flat", Role.RESIDENT, hash, true);
        saveUser(community1, email("res.inactive"), "Inactive User", Role.RESIDENT, hash, false);
        saveUser(community1, email("guard"), "Test Guard", Role.GUARD, hash, true);
        saveUser(community1, email("staff"), "Test Staff", Role.STAFF, hash, true);
        saveUser(community1, email("committee"), "Test Committee", Role.COMMITTEE, hash, true);

        saveUser(community2, email("admin2"), "Admin Two", Role.ADMIN, hash, true);
        UserEntity residentOther = saveUser(community2, email("res.other"), "Resident Other", Role.RESIDENT, hash, true);

        linkFlat(residentA, flatA, OccupancyType.OWNER, true);
        linkFlat(residentB, flatB, OccupancyType.TENANT, true);
        linkFlat(residentMulti, flatA, OccupancyType.OWNER, true);
        linkFlat(residentMulti, flatC, OccupancyType.OWNER, false);
        linkFlat(residentOther, flatOther, OccupancyType.OWNER, true);

        complaintA = saveComplaint(community1, flatA, residentA, "Tap leak in A-101", "Kitchen");
        complaintB = saveComplaint(community1, flatB, residentB, "Private issue in B-202", "Bedroom");
        complaintOtherCommunity = saveComplaint(community2, flatOther, residentOther, "Other community issue", "Lobby");
    }

    @Test
    void loginReturnsJwtWithCommunityIdAndExcludesPasswordHash() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email("res.a"), TEST_SECRET)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.communityId").value(community1.getId()))
                .andExpect(jsonPath("$.user.role").value("RESIDENT"))
                .andExpect(jsonPath("$.user.flatLabels[0]").value("A-101"))
                .andReturn();

        assertThat(result.getResponse().getContentAsString()).doesNotContain("passwordHash");
    }

    @Test
    void loginWithWrongPasswordUnknownEmailOrInvalidFieldsReturnsExpectedErrors() throws Exception {
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"wrong-password"}
                                """.formatted(email("res.a"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_CREDENTIALS"))
                .andExpect(jsonPath("$.correlationId").isNotEmpty());

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"wrong-password"}
                                """.formatted(email("nobody"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_CREDENTIALS"));

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"not-an-email","password":"abc"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        String tooLongPass = "a".repeat(73);
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email("res.a"), tooLongPass)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        String tooLongEmail = "a".repeat(190) + "@test.local";
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"abc"}
                                """.formatted(tooLongEmail)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
    }

    @Test
    void deactivatedUserCannotLoginOrUseExistingToken() throws Exception {
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email("res.inactive"), TEST_SECRET)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("INVALID_CREDENTIALS"));

        String token = login(email("res.a"));
        UserEntity user = userRepository.findByEmailIgnoreCase(email("res.a")).orElseThrow();
        user.setActive(false);
        userRepository.saveAndFlush(user);

        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/complaints")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void authMeReturnsCurrentUserAndRejectsUnauthenticatedAndBadTokens() throws Exception {
        String token = login(email("res.multi"));

        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(email("res.multi")))
                .andExpect(jsonPath("$.communityId").value(community1.getId()))
                .andExpect(jsonPath("$.flatIds.length()").value(2));

        mockMvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/complaints"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/complaints")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"X","locationZone":"Y","category":"PLUMBING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/complaints/summary"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/complaints/{id}", complaintA.getId()))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintA.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                """))
                .andExpect(status().isUnauthorized());

        // Signed token missing role claim must return 401 (not 500)
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(jwtSecret));
        UserEntity resA = userRepository.findByEmailIgnoreCase(email("res.a")).orElseThrow();
        String missingRoleToken = Jwts.builder()
                .issuer(jwtIssuer).audience().add(jwtAudience).and()
                .subject(String.valueOf(resA.getId()))
                .claim("communityId", community1.getId())
                .claim("email", resA.getEmail())
                .issuedAt(Date.from(Instant.now()))
                .expiration(Date.from(Instant.now().plusSeconds(3600)))
                .signWith(key).compact();

        mockMvc.perform(get("/api/v1/complaints")
                        .header("Authorization", "Bearer " + missingRoleToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("UNAUTHORIZED"));

        mockMvc.perform(get("/api/v1/complaints")
                        .header("Authorization", "Bearer malformed.jwt.value"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void unsafeCorrelationIdIsReplacedWithUuidAndSafeOneIsEchoed() throws Exception {
        MvcResult safeResult = mockMvc.perform(get("/api/v1/health")
                        .header("X-Correlation-ID", "trace_abc-123.ok"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Correlation-ID", "trace_abc-123.ok"))
                .andReturn();
        assertThat(safeResult.getResponse().getHeader("X-Correlation-ID")).isEqualTo("trace_abc-123.ok");

        MvcResult unsafeResult = mockMvc.perform(get("/api/v1/health")
                        .header("X-Correlation-ID", "bad id; DROP TABLE users"))
                .andExpect(status().isOk())
                .andReturn();
        String echoed = unsafeResult.getResponse().getHeader("X-Correlation-ID");
        assertThat(echoed).isNotEqualTo("bad id; DROP TABLE users");
        assertThat(echoed).matches("^[a-zA-Z0-9._-]{1,64}$");
    }

    @Test
    void residentSubmitDefaultsToPrimaryFlatAllowsOwnMultiFlatAndRejectsForeignFlat() throws Exception {
        String tokenA = login(email("res.a"));

        // Omitted flatId defaults to A-101 and persists resident-chosen category and urgency
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Water dripping",
                                  "description": "Pipe near sink",
                                  "locationZone": "Kitchen",
                                  "category": "PLUMBING",
                                  "urgency": "HIGH"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.communityId").value(community1.getId()))
                .andExpect(jsonPath("$.flatId").value(flatA.getId()))
                .andExpect(jsonPath("$.flatLabel").value("A-101"))
                .andExpect(jsonPath("$.category").value("PLUMBING"))
                .andExpect(jsonPath("$.urgency").value("HIGH"))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.version").value(0));

        // Resident cannot submit UNCATEGORISED or omit category/urgency
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "No category",
                                  "locationZone": "Kitchen",
                                  "category": "UNCATEGORISED",
                                  "urgency": "LOW"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_CATEGORY"));

        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Missing fields",
                                  "locationZone": "Kitchen"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        // Foreign flatId returns 404
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "flatId": %d,
                                  "title": "Spoofed flat",
                                  "locationZone": "Kitchen",
                                  "category": "PLUMBING",
                                  "urgency": "MEDIUM"
                                }
                                """.formatted(flatB.getId())))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));

        // Multi-flat resident can choose their second flat C-303
        String multiToken = login(email("res.multi"));
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + multiToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "flatId": %d,
                                  "title": "Balcony latch loose",
                                  "locationZone": "Balcony",
                                  "category": "AMENITIES",
                                  "urgency": "LOW"
                                }
                                """.formatted(flatC.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.flatId").value(flatC.getId()))
                .andExpect(jsonPath("$.flatLabel").value("C-303"))
                .andExpect(jsonPath("$.category").value("AMENITIES"))
                .andExpect(jsonPath("$.urgency").value("LOW"));

        // Zero-flat resident gets 403 NO_ACTIVE_FLAT on create and empty list on GET
        String noFlatToken = login(email("res.none"));
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + noFlatToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"No flat issue","locationZone":"Lobby","category":"HOUSEKEEPING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("NO_ACTIVE_FLAT"));

        mockMvc.perform(get("/api/v1/complaints")
                        .header("Authorization", "Bearer " + noFlatToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void idempotencyKeyPreventsDuplicateComplaintsAndCorsAllowsHeader() throws Exception {
        String tokenA = login(email("res.a"));
        String key = "idem-test-key-001";
        long countBefore = complaintRepository.count();

        MvcResult first = mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Duplicate test","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        long firstId = objectMapper.readTree(first.getResponse().getContentAsString()).get("id").asLong();

        MvcResult second = mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Duplicate test","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        long secondId = objectMapper.readTree(second.getResponse().getContentAsString()).get("id").asLong();

        assertThat(secondId).isEqualTo(firstId);
        assertThat(complaintRepository.count()).isEqualTo(countBefore + 1);

        // Invalid key rejected
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + tokenA)
                        .header("Idempotency-Key", "bad key!")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Bad key","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_IDEMPOTENCY_KEY"));

        // CORS preflight allows Idempotency-Key header
        mockMvc.perform(options("/api/v1/complaints")
                        .header("Origin", "http://localhost:5173")
                        .header("Access-Control-Request-Method", "POST")
                        .header("Access-Control-Request-Headers", "Authorization,Content-Type,Idempotency-Key"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Headers", org.hamcrest.Matchers.containsString("Idempotency-Key")));
    }

    @Test
    void residentGets404ForOtherFlatAndNonexistentComplaint() throws Exception {
        String tokenA = login(email("res.a"));

        mockMvc.perform(get("/api/v1/complaints/{id}", complaintA.getId())
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(complaintA.getId()));

        mockMvc.perform(get("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));

        mockMvc.perform(get("/api/v1/complaints/{id}", 999999L)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));
    }

    @Test
    void guardStaffAndCommitteeAreDeniedComplaintAccessAndResidentCannotPatch() throws Exception {
        String residentToken = login(email("res.a"));
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintA.getId())
                        .header("Authorization", "Bearer " + residentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("FORBIDDEN"));
        mockMvc.perform(get("/api/v1/complaints/summary")
                        .header("Authorization", "Bearer " + residentToken))
                .andExpect(status().isForbidden());

        for (String emailAddr : new String[]{email("guard"), email("staff"), email("committee")}) {
            String roleToken = login(emailAddr);
            mockMvc.perform(get("/api/v1/complaints").header("Authorization", "Bearer " + roleToken))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/complaints/summary").header("Authorization", "Bearer " + roleToken))
                    .andExpect(status().isForbidden());
            mockMvc.perform(get("/api/v1/complaints/{id}", complaintA.getId()).header("Authorization", "Bearer " + roleToken))
                    .andExpect(status().isForbidden());
            mockMvc.perform(post("/api/v1/complaints")
                            .header("Authorization", "Bearer " + roleToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"title":"Denied","locationZone":"Gate","category":"PARKING_SECURITY","urgency":"LOW"}
                                    """))
                    .andExpect(status().isForbidden());
            mockMvc.perform(patch("/api/v1/complaints/{id}", complaintA.getId())
                            .header("Authorization", "Bearer " + roleToken)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                    """))
                    .andExpect(status().isForbidden());
        }
    }

    @Test
    void communityIsolationPreventsAdminReadingOrUpdatingAnotherCommunity() throws Exception {
        String admin1 = login(email("admin"));
        String admin2 = login(email("admin2"));

        mockMvc.perform(get("/api/v1/complaints").header("Authorization", "Bearer " + admin1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2));

        mockMvc.perform(get("/api/v1/complaints").header("Authorization", "Bearer " + admin2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(complaintOtherCommunity.getId()));

        mockMvc.perform(get("/api/v1/complaints/{id}", complaintOtherCommunity.getId())
                        .header("Authorization", "Bearer " + admin1))
                .andExpect(status().isNotFound());

        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintOtherCommunity.getId())
                        .header("Authorization", "Bearer " + admin1)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    void adminUpdateEnforcesVersionStateMachineNotesPreservationAndCategoryRule() throws Exception {
        String adminToken = login(email("admin"));

        // Missing version -> 400
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"HIGH","status":"IN_PROGRESS"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        // Invalid jump OPEN -> RESOLVED -> 409
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"HIGH","status":"RESOLVED","version":0}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("INVALID_STATUS_TRANSITION"));

        // Valid OPEN -> IN_PROGRESS (v0 -> v1) with urgency change and notes
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "ELECTRICAL",
                                  "urgency": "HIGH",
                                  "status": "IN_PROGRESS",
                                  "resolutionNotes": "Assigned to electrician",
                                  "version": 0
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.category").value("ELECTRICAL"))
                .andExpect(jsonPath("$.urgency").value("HIGH"))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.resolutionNotes").value("Assigned to electrician"))
                .andExpect(jsonPath("$.version").value(1));

        // Stale version 0 -> 409 CONFLICT
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"HIGH","status":"RESOLVED","version":0}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("CONFLICT"));

        // Resetting category back to UNCATEGORISED -> 400
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"UNCATEGORISED","urgency":"HIGH","status":"IN_PROGRESS","version":1}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_CATEGORY"));

        // Null/omitted resolutionNotes preserves existing notes; IN_PROGRESS -> RESOLVED (v1 -> v2)
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"MEDIUM","status":"RESOLVED","version":1}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.urgency").value("MEDIUM"))
                .andExpect(jsonPath("$.status").value("RESOLVED"))
                .andExpect(jsonPath("$.resolutionNotes").value("Assigned to electrician"))
                .andExpect(jsonPath("$.version").value(2));

        // Allowed rework transition RESOLVED -> IN_PROGRESS (v2 -> v3)
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"MEDIUM","status":"IN_PROGRESS","version":2}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.version").value(3));

        // IN_PROGRESS -> RESOLVED (v3 -> v4) -> CLOSED (v4 -> v5)
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"LOW","status":"RESOLVED","version":3}
                                """))
                .andExpect(status().isOk());
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"LOW","status":"CLOSED","version":4}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CLOSED"))
                .andExpect(jsonPath("$.version").value(5));

        // CLOSED -> OPEN rejected -> 409
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"ELECTRICAL","urgency":"LOW","status":"OPEN","version":5}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void filtersPaginationSortingAndErrorHandlersReturnCorrectStatuses() throws Exception {
        String adminToken = login(email("admin"));
        String residentToken = login(email("res.a"));

        // Update complaintA to PLUMBING / HIGH / IN_PROGRESS to test filters
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/complaints?status=IN_PROGRESS&category=PLUMBING&urgency=HIGH&page=-5&size=500")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(100))
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(complaintA.getId()));

        // Blank description / resolutionNotes rejected with 400
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + residentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Valid","description":"   ","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"MEDIUM","status":"OPEN","resolutionNotes":"   ","version":0}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));

        // Max-length checks
        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + residentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"%s","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """.formatted("T".repeat(121))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + residentToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"title":"Ok","description":"%s","locationZone":"Kitchen","category":"PLUMBING","urgency":"MEDIUM"}
                                """.formatted("D".repeat(2001))))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintB.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"MEDIUM","status":"OPEN","resolutionNotes":"%s","version":0}
                                """.formatted("N".repeat(2001))))
                .andExpect(status().isBadRequest());

        // Malformed path/query params -> 400 (not 500)
        mockMvc.perform(get("/api/v1/complaints/not-a-number")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_PARAMETER"));

        mockMvc.perform(get("/api/v1/complaints?status=BOGUS")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_PARAMETER"));

        mockMvc.perform(get("/api/v1/complaints/summary?period=YEAR")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_PARAMETER"));

        // Unsupported HTTP method -> 405
        mockMvc.perform(delete("/api/v1/complaints/{id}", complaintA.getId())
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.error").value("METHOD_NOT_ALLOWED"));

        // Invalid JSON enum -> 400
        mockMvc.perform(patch("/api/v1/complaints/{id}", complaintA.getId())
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"INVALID_CAT","urgency":"MEDIUM","status":"OPEN","version":0}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_REQUEST_BODY"));

        // Nonexistent complaint PATCH -> 404
        mockMvc.perform(patch("/api/v1/complaints/{id}", 999999L)
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"category":"PLUMBING","urgency":"HIGH","status":"IN_PROGRESS","version":0}
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    void checkConstraintsRejectInvalidEnumValuesInDatabase() {
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO flats (community_id, tower_code, flat_number, floor_number, status, created_at) VALUES (?, 'Z', '999', 9, 'BROKEN', CURRENT_TIMESTAMP)",
                community1.getId()
        ))
                .isInstanceOf(DataAccessException.class)
                .satisfies(ex -> assertThat(ex.getMessage()).containsIgnoringCase("chk_flats_status"));

        UserEntity resA = userRepository.findByEmailIgnoreCase(email("res.a")).orElseThrow();
        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO complaints (community_id, flat_id, created_by_user_id, title, location_zone, category, status, version, created_at, updated_at) VALUES (?, ?, ?, 'T', 'L', 'INVALID', 'OPEN', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                community1.getId(), flatA.getId(), resA.getId()
        ))
                .isInstanceOf(DataAccessException.class)
                .satisfies(ex -> assertThat(ex.getMessage()).containsIgnoringCase("chk_complaints_category"));

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO complaints (community_id, flat_id, created_by_user_id, title, location_zone, category, urgency, status, version, created_at, updated_at) VALUES (?, ?, ?, 'T', 'L', 'PLUMBING', 'MEDIUM', 'BOGUS', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                community1.getId(), flatA.getId(), resA.getId()
        ))
                .isInstanceOf(DataAccessException.class)
                .satisfies(ex -> assertThat(ex.getMessage()).containsIgnoringCase("chk_complaints_status"));

        assertThatThrownBy(() -> jdbcTemplate.update(
                "INSERT INTO complaints (community_id, flat_id, created_by_user_id, title, location_zone, category, urgency, status, version, created_at, updated_at) VALUES (?, ?, ?, 'T', 'L', 'PLUMBING', 'CRITICAL', 'OPEN', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
                community1.getId(), flatA.getId(), resA.getId()
        ))
                .isInstanceOf(DataAccessException.class)
                .satisfies(ex -> assertThat(ex.getMessage()).containsIgnoringCase("chk_complaints_urgency"));
    }

    @Test
    void adminSummaryAggregatesCountsByPeriodAndListsOpenIssuesByUrgencyWithTenantIsolation() throws Exception {
        String admin1 = login(email("admin"));
        String admin2 = login(email("admin2"));

        // Update complaintA to PLUMBING / LOW / OPEN and complaintB to ELECTRICAL / HIGH / IN_PROGRESS
        complaintA.setCategory(ComplaintCategory.PLUMBING);
        complaintA.setUrgency(ComplaintUrgency.LOW);
        complaintA.setStatus(ComplaintStatus.OPEN);
        complaintRepository.saveAndFlush(complaintA);

        complaintB.setCategory(ComplaintCategory.ELECTRICAL);
        complaintB.setUrgency(ComplaintUrgency.HIGH);
        complaintB.setStatus(ComplaintStatus.IN_PROGRESS);
        complaintRepository.saveAndFlush(complaintB);

        // Move complaintB back 40 days so it falls outside TODAY/WEEK/MONTH counts, yet remains in openIssues
        Instant fortyDaysAgo = Instant.now().minusSeconds(40L * 24 * 3600);
        jdbcTemplate.update(
                "UPDATE complaints SET created_at = ? WHERE id = ?",
                java.sql.Timestamp.from(fortyDaysAgo),
                complaintB.getId()
        );

        // TODAY count for community1 includes complaintA only, while openIssues includes both (HIGH first)
        mockMvc.perform(get("/api/v1/complaints/summary?period=TODAY")
                        .header("Authorization", "Bearer " + admin1))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.period").value("TODAY"))
                .andExpect(jsonPath("$.timezone").value("UTC"))
                .andExpect(jsonPath("$.totalCount").value(1))
                .andExpect(jsonPath("$.byCategory.PLUMBING").value(1))
                .andExpect(jsonPath("$.byCategory.ELECTRICAL").value(0))
                .andExpect(jsonPath("$.byStatus.OPEN").value(1))
                .andExpect(jsonPath("$.byStatus.IN_PROGRESS").value(0))
                .andExpect(jsonPath("$.byUrgency.LOW").value(1))
                .andExpect(jsonPath("$.byUrgency.MEDIUM").value(0))
                .andExpect(jsonPath("$.byUrgency.HIGH").value(0))
                .andExpect(jsonPath("$.openCount").value(2))
                .andExpect(jsonPath("$.openIssues[0].id").value(complaintB.getId()))
                .andExpect(jsonPath("$.openIssues[0].urgency").value("HIGH"))
                .andExpect(jsonPath("$.openIssues[1].id").value(complaintA.getId()))
                .andExpect(jsonPath("$.openIssues[1].urgency").value("LOW"));

        // Community2 sees only its own 1 complaint
        mockMvc.perform(get("/api/v1/complaints/summary?period=MONTH")
                        .header("Authorization", "Bearer " + admin2))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalCount").value(1))
                .andExpect(jsonPath("$.openCount").value(1))
                .andExpect(jsonPath("$.openIssues[0].id").value(complaintOtherCommunity.getId()));
    }

    @Test
    void loginRateLimiterReturns429WhenExceeded() throws Exception {
        // Test profile allows 100 attempts per key per 60s
        for (int i = 0; i < 100; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email":"ratelimit@test.local","password":"wrong"}
                                    """))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"ratelimit@test.local","password":"wrong"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("TOO_MANY_REQUESTS"));
    }

    private String email(String localPart) {
        return localPart + "." + suffix + "@test.local";
    }

    private String login(String email) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email, TEST_SECRET)))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode json = objectMapper.readTree(result.getResponse().getContentAsString());
        return json.get("accessToken").asText();
    }

    private CommunityEntity saveCommunity(String name) {
        CommunityEntity community = new CommunityEntity();
        community.setName(name);
        community.setTimezone("UTC");
        return communityRepository.save(community);
    }

    private FlatEntity saveFlat(CommunityEntity community, String tower, String number, int floor) {
        FlatEntity flat = new FlatEntity();
        flat.setCommunity(community);
        flat.setTowerCode(tower);
        flat.setFlatNumber(number);
        flat.setFloorNumber(floor);
        flat.setStatus("OCCUPIED");
        return flatRepository.save(flat);
    }

    private UserEntity saveUser(
            CommunityEntity community,
            String email,
            String fullName,
            Role role,
            String hash,
            boolean active
    ) {
        UserEntity user = new UserEntity();
        user.setCommunity(community);
        user.setEmail(email);
        user.setFullName(fullName);
        user.setRole(role);
        user.setPasswordHash(hash);
        user.setActive(active);
        return userRepository.save(user);
    }

    private void linkFlat(UserEntity user, FlatEntity flat, OccupancyType occupancyType, boolean primary) {
        UserFlatEntity link = new UserFlatEntity();
        link.setUser(user);
        link.setFlat(flat);
        link.setOccupancyType(occupancyType);
        link.setPrimaryFlat(primary);
        link.setActive(true);
        userFlatRepository.save(link);
    }

    private ComplaintEntity saveComplaint(
            CommunityEntity community,
            FlatEntity flat,
            UserEntity creator,
            String title,
            String zone
    ) {
        ComplaintEntity c = new ComplaintEntity();
        c.setCommunity(community);
        c.setFlat(flat);
        c.setCreatedBy(creator);
        c.setTitle(title);
        c.setDescription("Fake test complaint for " + flat.displayLabel());
        c.setLocationZone(zone);
        c.setCategory(ComplaintCategory.PLUMBING);
        c.setUrgency(ComplaintUrgency.MEDIUM);
        c.setStatus(ComplaintStatus.OPEN);
        return complaintRepository.save(c);
    }
}
