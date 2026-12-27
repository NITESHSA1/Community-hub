package com.communityhub.notification;

import com.communityhub.auth.LoginRateLimiter;
import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.auth.UserRepository;
import com.communityhub.community.CommunityEntity;
import com.communityhub.community.CommunityRepository;
import com.communityhub.complaint.ComplaintCategory;
import com.communityhub.complaint.ComplaintEntity;
import com.communityhub.complaint.ComplaintReminderService;
import com.communityhub.complaint.ComplaintRepository;
import com.communityhub.complaint.ComplaintStatus;
import com.communityhub.complaint.ComplaintUrgency;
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
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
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
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class NotificationSliceIntegrationTest {

    private static final String TEST_SECRET = "NotifTestPass!2026";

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
    private ComplaintReminderService complaintReminderService;

    @MockitoSpyBean
    private NotificationService notificationService;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginRateLimiter loginRateLimiter;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PlatformTransactionManager transactionManager;

    private String suffix;
    private CommunityEntity community1;
    private CommunityEntity community2;
    private CommunityEntity communityNoAdmin;
    private FlatEntity flatA;
    private FlatEntity flatB;
    private FlatEntity flatNoAdmin;
    private UserEntity admin1;
    private UserEntity admin2;
    private UserEntity residentA;
    private UserEntity residentB;
    private UserEntity residentNoAdmin;
    private UserEntity guard1;
    private String admin1Email;
    private String admin2Email;
    private String residentAEmail;
    private String residentBEmail;
    private String guard1Email;

    private final List<Long> createdUserFlatIds = new ArrayList<>();
    private final List<Long> createdUserIds = new ArrayList<>();
    private final List<Long> createdFlatIds = new ArrayList<>();
    private final List<Long> createdCommunityIds = new ArrayList<>();

    @BeforeEach
    void setUp() {
        loginRateLimiter.reset();
        reset(notificationService);
        suffix = UUID.randomUUID().toString().substring(0, 8);
        String hash = passwordEncoder.encode(TEST_SECRET);

        community1 = saveCommunity("Notif One " + suffix);
        community2 = saveCommunity("Notif Two " + suffix);
        communityNoAdmin = saveCommunity("Notif NoAdmin " + suffix);

        flatA = saveFlat(community1, "A", "101", 1);
        flatB = saveFlat(community1, "B", "202", 2);
        flatNoAdmin = saveFlat(communityNoAdmin, "N", "100", 1);

        admin1Email = "admin1." + suffix + "@test.local";
        admin2Email = "admin2." + suffix + "@test.local";
        residentAEmail = "resa." + suffix + "@test.local";
        residentBEmail = "resb." + suffix + "@test.local";
        guard1Email = "guard1." + suffix + "@test.local";

        admin1 = saveUser(community1, admin1Email, "Admin One", Role.ADMIN, hash);
        admin2 = saveUser(community2, admin2Email, "Admin Two", Role.ADMIN, hash);
        residentA = saveUser(community1, residentAEmail, "Resident A", Role.RESIDENT, hash);
        residentB = saveUser(community1, residentBEmail, "Resident B", Role.RESIDENT, hash);
        residentNoAdmin = saveUser(communityNoAdmin, "resn." + suffix + "@test.local", "Resident NoAdmin", Role.RESIDENT, hash);
        guard1 = saveUser(community1, guard1Email, "Guard One", Role.GUARD, hash);

        linkFlat(residentA, flatA, OccupancyType.OWNER);
        linkFlat(residentB, flatB, OccupancyType.TENANT);
        linkFlat(residentNoAdmin, flatNoAdmin, OccupancyType.OWNER);
    }

    @AfterEach
    void tearDown() {
        reset(notificationService);
        List<Long> communityIds = List.of(community1.getId(), community2.getId(), communityNoAdmin.getId());
        for (Long cid : communityIds) {
            jdbcTemplate.update("DELETE FROM notifications WHERE community_id = ?", cid);
            jdbcTemplate.update("DELETE FROM idempotency_keys WHERE community_id = ?", cid);
            jdbcTemplate.update("DELETE FROM visitors WHERE community_id = ?", cid);
            jdbcTemplate.update("DELETE FROM complaints WHERE community_id = ?", cid);
        }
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
    void complaintCreateAndStatusChangeNotifyRightRecipientsOnly() throws Exception {
        String residentAToken = login(residentAEmail);
        String residentBToken = login(residentBEmail);
        String admin1Token = login(admin1Email);
        String admin2Token = login(admin2Email);
        String guard1Token = login(guard1Email);

        // Resident A creates complaint -> Admin 1 gets COMPLAINT_CREATED; others do not.
        MvcResult createdResult = mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + residentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Water leak in bathroom",
                                  "description": "Pipe dripping steadily",
                                  "locationZone": "Bathroom",
                                  "category": "PLUMBING",
                                  "urgency": "HIGH"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode created = objectMapper.readTree(createdResult.getResponse().getContentAsString());
        long complaintId = created.get("id").asLong();
        int version = created.get("version").asInt();

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + admin1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(1));

        mockMvc.perform(get("/api/v1/notifications")
                        .header("Authorization", "Bearer " + admin1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].type").value("COMPLAINT_CREATED"))
                .andExpect(jsonPath("$.content[0].referenceType").value("COMPLAINT"))
                .andExpect(jsonPath("$.content[0].referenceId").value(complaintId))
                .andExpect(jsonPath("$.content[0].read").value(false));

        // Other community admin, residents, and guard receive 0 notifications
        for (String token : List.of(admin2Token, residentAToken, residentBToken, guard1Token)) {
            mockMvc.perform(get("/api/v1/notifications/unread-count")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.unreadCount").value(0));
        }

        // Same-status edit (category/urgency/notes only) creates NO status change notification
        MvcResult sameStatusResult = mockMvc.perform(patch("/api/v1/complaints/" + complaintId)
                        .header("Authorization", "Bearer " + admin1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "PLUMBING",
                                  "urgency": "MEDIUM",
                                  "status": "OPEN",
                                  "resolutionNotes": "Assigned plumber",
                                  "version": %d
                                }
                                """.formatted(version)))
                .andExpect(status().isOk())
                .andReturn();
        int nextVersion = objectMapper.readTree(sameStatusResult.getResponse().getContentAsString())
                .get("version").asInt();

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        // Actual status change OPEN -> IN_PROGRESS notifies Resident A only
        mockMvc.perform(patch("/api/v1/complaints/" + complaintId)
                        .header("Authorization", "Bearer " + admin1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "PLUMBING",
                                  "urgency": "MEDIUM",
                                  "status": "IN_PROGRESS",
                                  "resolutionNotes": "Work started",
                                  "version": %d
                                }
                                """.formatted(nextVersion)))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/notifications")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].type").value("COMPLAINT_STATUS_CHANGED"))
                .andExpect(jsonPath("$.content[0].referenceId").value(complaintId));

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + residentBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));
    }

    @Test
    void visitorRequestNotifiesFlatResidentsAndEnforcesCrossUserIsolationAndMarkRead() throws Exception {
        String guardToken = login(guard1Email);
        String residentAToken = login(residentAEmail);
        String residentBToken = login(residentBEmail);
        String adminToken = login(admin1Email);

        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guardToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Ravi", "purpose": "Delivery"}
                                """.formatted(flatA.getId())))
                .andExpect(status().isCreated());

        // Resident A gets VISITOR_REQUESTED
        MvcResult listA = mockMvc.perform(get("/api/v1/notifications")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(1))
                .andExpect(jsonPath("$.content[0].type").value("VISITOR_REQUESTED"))
                .andExpect(jsonPath("$.content[0].referenceType").value("VISITOR"))
                .andExpect(jsonPath("$.content[0].read").value(false))
                .andReturn();
        long notifAId = objectMapper.readTree(listA.getResponse().getContentAsString())
                .get("content").get(0).get("id").asLong();

        // Resident B and Admin get 0 notifications
        mockMvc.perform(get("/api/v1/notifications")
                        .header("Authorization", "Bearer " + residentBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(0));

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        // Cross-user IDOR: Resident B tries to mark Resident A's notification read -> 404
        mockMvc.perform(patch("/api/v1/notifications/" + notifAId + "/read")
                        .header("Authorization", "Bearer " + residentBToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("NOT_FOUND"));

        // Resident A's notification is still unread
        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(1));

        // Resident A marks own notification read (idempotent)
        MvcResult mark1 = mockMvc.perform(patch("/api/v1/notifications/" + notifAId + "/read")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true))
                .andExpect(jsonPath("$.readAt").isNotEmpty())
                .andReturn();
        String firstReadAt = objectMapper.readTree(mark1.getResponse().getContentAsString())
                .get("readAt").asText();

        mockMvc.perform(patch("/api/v1/notifications/" + notifAId + "/read")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true))
                .andExpect(jsonPath("$.readAt").value(firstReadAt));

        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        // unreadOnly filter excludes read notification
        mockMvc.perform(get("/api/v1/notifications?unreadOnly=true")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(0));

        // Create two more visitor notifications for A and verify mark-all-read only affects A
        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guardToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Guest Two", "purpose": "Guest"}
                                """.formatted(flatA.getId())))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guardToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Guest For B", "purpose": "Cab"}
                                """.formatted(flatB.getId())))
                .andExpect(status().isCreated());

        mockMvc.perform(post("/api/v1/notifications/read-all")
                        .header("Authorization", "Bearer " + residentAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.markedReadCount").value(1))
                .andExpect(jsonPath("$.unreadCount").value(0));

        // Resident B's notification remains unread
        mockMvc.perform(get("/api/v1/notifications/unread-count")
                        .header("Authorization", "Bearer " + residentBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(1));
    }

    @Test
    void overdueRemindersFireOnceForOpenAndInProgressOnlyWithoutBumpingVersion() throws Exception {
        String admin1Token = login(admin1Email);

        ComplaintEntity openOld = saveComplaint(community1, flatA, residentA, "Old Open", ComplaintStatus.OPEN);
        ComplaintEntity inProgressOld = saveComplaint(community1, flatA, residentA, "Old InProgress", ComplaintStatus.IN_PROGRESS);
        ComplaintEntity resolvedOld = saveComplaint(community1, flatA, residentA, "Old Resolved", ComplaintStatus.RESOLVED);
        ComplaintEntity closedOld = saveComplaint(community1, flatA, residentA, "Old Closed", ComplaintStatus.CLOSED);
        ComplaintEntity recentOpen = saveComplaint(community1, flatA, residentA, "Recent Open", ComplaintStatus.OPEN);
        ComplaintEntity noAdminOld = saveComplaint(communityNoAdmin, flatNoAdmin, residentNoAdmin, "NoAdmin Old", ComplaintStatus.OPEN);

        Instant thirtyHoursAgo = Instant.now().minus(30, ChronoUnit.HOURS);
        for (ComplaintEntity c : List.of(openOld, inProgressOld, resolvedOld, closedOld, noAdminOld)) {
            jdbcTemplate.update(
                    "UPDATE complaints SET created_at = ? WHERE id = ?",
                    Timestamp.from(thirtyHoursAgo),
                    c.getId()
            );
        }

        int initialVersion = openOld.getVersion();

        // Concurrent sweep from two threads: exactly 2 overdue complaints reminded (openOld, inProgressOld)
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        Future<Integer> f1 = pool.submit(() -> {
            start.await(5, TimeUnit.SECONDS);
            return complaintReminderService.sendOverdueReminders();
        });
        Future<Integer> f2 = pool.submit(() -> {
            start.await(5, TimeUnit.SECONDS);
            return complaintReminderService.sendOverdueReminders();
        });
        start.countDown();
        int totalReminded = f1.get(10, TimeUnit.SECONDS) + f2.get(10, TimeUnit.SECONDS);
        pool.shutdown();

        assertThat(totalReminded).isEqualTo(2);

        // Second sweep creates zero duplicates
        assertThat(complaintReminderService.sendOverdueReminders()).isEqualTo(0);

        // Verify admin1 received exactly 2 overdue reminders (none for resolved, closed, or recent)
        MvcResult notifResult = mockMvc.perform(get("/api/v1/notifications")
                        .header("Authorization", "Bearer " + admin1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(2))
                .andReturn();
        JsonNode content = objectMapper.readTree(notifResult.getResponse().getContentAsString()).get("content");
        List<Long> remindedIds = new ArrayList<>();
        for (JsonNode n : content) {
            assertThat(n.get("type").asText()).isEqualTo("COMPLAINT_OVERDUE_REMINDER");
            remindedIds.add(n.get("referenceId").asLong());
        }
        assertThat(remindedIds).containsExactlyInAnyOrder(openOld.getId(), inProgressOld.getId());
        assertThat(remindedIds).doesNotContain(resolvedOld.getId(), closedOld.getId(), recentOpen.getId());

        // Zero-admin community leaves overdue_reminded_at NULL
        Timestamp noAdminRemindedAt = jdbcTemplate.queryForObject(
                "SELECT overdue_reminded_at FROM complaints WHERE id = ?",
                Timestamp.class,
                noAdminOld.getId()
        );
        assertThat(noAdminRemindedAt).isNull();

        // complaints.version was NOT bumped by reminder sweep -> admin PATCH with initialVersion succeeds
        mockMvc.perform(patch("/api/v1/complaints/" + openOld.getId())
                        .header("Authorization", "Bearer " + admin1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "PLUMBING",
                                  "urgency": "HIGH",
                                  "status": "IN_PROGRESS",
                                  "resolutionNotes": "Picked up after reminder",
                                  "version": %d
                                }
                                """.formatted(initialVersion)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
    }

    @Test
    void failedNotificationDoesNotFailOrRollbackPrimaryComplaintOrVisitorActions() throws Exception {
        String residentAToken = login(residentAEmail);
        String admin1Token = login(admin1Email);
        String guard1Token = login(guard1Email);

        doThrow(new RuntimeException("Simulated notification outage"))
                .when(notificationService).notifyAdminsOfNewComplaint(any(), any(), any(), any(), any(), any());
        doThrow(new RuntimeException("Simulated notification outage"))
                .when(notificationService).notifyResidentsOfComplaintStatusChange(any(), any(), any(), any(), any());
        doThrow(new RuntimeException("Simulated notification outage"))
                .when(notificationService).notifyResidentsOfVisitorRequest(any(), any(), any(), any(), any(), any());

        // Complaint creation still returns 201 and persists
        MvcResult complaintRes = mockMvc.perform(post("/api/v1/complaints")
                        .header("Authorization", "Bearer " + residentAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Outage-resilient complaint",
                                  "locationZone": "Lobby",
                                  "category": "ELECTRICAL",
                                  "urgency": "MEDIUM"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode complaintJson = objectMapper.readTree(complaintRes.getResponse().getContentAsString());
        long complaintId = complaintJson.get("id").asLong();
        int version = complaintJson.get("version").asInt();

        // Complaint status update still returns 200 and persists
        mockMvc.perform(patch("/api/v1/complaints/" + complaintId)
                        .header("Authorization", "Bearer " + admin1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "category": "ELECTRICAL",
                                  "urgency": "MEDIUM",
                                  "status": "IN_PROGRESS",
                                  "version": %d
                                }
                                """.formatted(version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        // Visitor creation still returns 201 and persists
        mockMvc.perform(post("/api/v1/visitors")
                        .header("Authorization", "Bearer " + guard1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"flatId": %d, "visitorName": "Resilient Guest", "purpose": "Guest"}
                                """.formatted(flatA.getId())))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"));

        // Verify zero notifications persisted during simulated outage
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE community_id = ?",
                Integer.class,
                community1.getId()
        );
        assertThat(count).isZero();
    }

    @Test
    void rolledBackComplaintTransactionProducesNoNotification() {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            saveComplaint(community1, flatA, residentA, "Will roll back", ComplaintStatus.OPEN);
            throw new RuntimeException("force rollback");
        })).isInstanceOf(RuntimeException.class);

        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE community_id = ?",
                Integer.class,
                community1.getId()
        );
        assertThat(count).isZero();
    }

    @Test
    void dbConstraintsRejectInvalidTypeAndDuplicateDedupeKey() {
        assertThatThrownBy(() -> jdbcTemplate.update(
                """
                INSERT INTO notifications (community_id, recipient_user_id, type, title, message, is_read, created_at)
                VALUES (?, ?, 'BOGUS_TYPE', 'Title', 'Msg', false, CURRENT_TIMESTAMP)
                """,
                community1.getId(),
                admin1.getId()
        )).isInstanceOf(DataAccessException.class);

        jdbcTemplate.update(
                """
                INSERT INTO notifications (community_id, recipient_user_id, type, title, message, dedupe_key, is_read, created_at)
                VALUES (?, ?, 'COMPLAINT_OVERDUE_REMINDER', 'Title', 'Msg', ?, false, CURRENT_TIMESTAMP)
                """,
                community1.getId(),
                admin1.getId(),
                "DEDUPE_TEST_" + suffix
        );

        assertThatThrownBy(() -> jdbcTemplate.update(
                """
                INSERT INTO notifications (community_id, recipient_user_id, type, title, message, dedupe_key, is_read, created_at)
                VALUES (?, ?, 'COMPLAINT_OVERDUE_REMINDER', 'Title', 'Msg', ?, false, CURRENT_TIMESTAMP)
                """,
                community1.getId(),
                admin1.getId(),
                "DEDUPE_TEST_" + suffix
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

    private FlatEntity saveFlat(CommunityEntity community, String tower, String number, int floor) {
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

    private void linkFlat(UserEntity user, FlatEntity flat, OccupancyType occupancyType) {
        UserFlatEntity link = new UserFlatEntity();
        link.setUser(user);
        link.setFlat(flat);
        link.setOccupancyType(occupancyType);
        link.setPrimaryFlat(true);
        link.setActive(true);
        createdUserFlatIds.add(userFlatRepository.saveAndFlush(link).getId());
    }

    private ComplaintEntity saveComplaint(
            CommunityEntity community,
            FlatEntity flat,
            UserEntity creator,
            String title,
            ComplaintStatus status
    ) {
        ComplaintEntity c = new ComplaintEntity();
        c.setCommunity(community);
        c.setFlat(flat);
        c.setCreatedBy(creator);
        c.setTitle(title);
        c.setLocationZone("Hall");
        c.setCategory(ComplaintCategory.PLUMBING);
        c.setUrgency(ComplaintUrgency.MEDIUM);
        c.setStatus(status);
        return complaintRepository.saveAndFlush(c);
    }
}
