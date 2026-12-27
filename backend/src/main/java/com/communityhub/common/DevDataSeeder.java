package com.communityhub.common;

import com.communityhub.auth.Role;
import com.communityhub.auth.UserEntity;
import com.communityhub.auth.UserRepository;
import com.communityhub.community.CommunityEntity;
import com.communityhub.community.CommunityRepository;
import com.communityhub.complaint.ComplaintCategory;
import com.communityhub.complaint.ComplaintEntity;
import com.communityhub.complaint.ComplaintRepository;
import com.communityhub.complaint.ComplaintStatus;
import com.communityhub.complaint.ComplaintUrgency;
import com.communityhub.flat.FlatEntity;
import com.communityhub.flat.FlatRepository;
import com.communityhub.flat.OccupancyType;
import com.communityhub.flat.UserFlatEntity;
import com.communityhub.flat.UserFlatRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@Profile("dev")
public class DevDataSeeder implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DevDataSeeder.class);

    private final CommunityRepository communityRepository;
    private final UserRepository userRepository;
    private final FlatRepository flatRepository;
    private final UserFlatRepository userFlatRepository;
    private final ComplaintRepository complaintRepository;
    private final PasswordEncoder passwordEncoder;
    private final String demoPassword;

    public DevDataSeeder(
            CommunityRepository communityRepository,
            UserRepository userRepository,
            FlatRepository flatRepository,
            UserFlatRepository userFlatRepository,
            ComplaintRepository complaintRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.demo.password:}") String demoPassword
    ) {
        this.communityRepository = communityRepository;
        this.userRepository = userRepository;
        this.flatRepository = flatRepository;
        this.userFlatRepository = userFlatRepository;
        this.complaintRepository = complaintRepository;
        this.passwordEncoder = passwordEncoder;
        this.demoPassword = demoPassword;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (userRepository.count() > 0) {
            return;
        }
        if (demoPassword == null || demoPassword.isBlank()) {
            log.info("Skipping dev demo seed because DEMO_USER_PASSWORD is not set.");
            return;
        }

        CommunityEntity community = communityRepository.findByName("Default Community")
                .orElseGet(() -> {
                    CommunityEntity c = new CommunityEntity();
                    c.setName("Default Community");
                    c.setTimezone("UTC");
                    return communityRepository.save(c);
                });

        String hash = passwordEncoder.encode(demoPassword);

        FlatEntity flatA = createFlat(community, "A", "101", 1);
        FlatEntity flatB = createFlat(community, "B", "202", 2);

        createUser(community, "admin@example.test", "Demo Admin", Role.ADMIN, hash);
        UserEntity residentA = createUser(community, "resident.a101@example.test", "Demo Resident A", Role.RESIDENT, hash);
        UserEntity residentB = createUser(community, "resident.b202@example.test", "Demo Resident B", Role.RESIDENT, hash);
        createUser(community, "guard@example.test", "Demo Guard", Role.GUARD, hash);

        linkUserFlat(residentA, flatA, OccupancyType.OWNER);
        linkUserFlat(residentB, flatB, OccupancyType.TENANT);

        createComplaint(community, flatA, residentA, "Kitchen tap dripping", "Steady drip under the sink since yesterday.", "Kitchen", ComplaintCategory.PLUMBING, ComplaintUrgency.MEDIUM);
        createComplaint(community, flatB, residentB, "Corridor light flickering", "Light outside lift lobby blinks repeatedly.", "Floor 2 Lobby", ComplaintCategory.ELECTRICAL, ComplaintUrgency.LOW);

        log.info("Seeded fake dev demo data: 1 community, 2 flats, 4 users (@example.test), 2 complaints.");
    }

    private FlatEntity createFlat(CommunityEntity community, String tower, String number, int floor) {
        FlatEntity flat = new FlatEntity();
        flat.setCommunity(community);
        flat.setTowerCode(tower);
        flat.setFlatNumber(number);
        flat.setFloorNumber(floor);
        flat.setStatus("OCCUPIED");
        return flatRepository.save(flat);
    }

    private UserEntity createUser(CommunityEntity community, String email, String fullName, Role role, String hash) {
        UserEntity user = new UserEntity();
        user.setCommunity(community);
        user.setEmail(email);
        user.setFullName(fullName);
        user.setRole(role);
        user.setPasswordHash(hash);
        user.setActive(true);
        return userRepository.save(user);
    }

    private void linkUserFlat(UserEntity user, FlatEntity flat, OccupancyType occupancyType) {
        UserFlatEntity link = new UserFlatEntity();
        link.setUser(user);
        link.setFlat(flat);
        link.setOccupancyType(occupancyType);
        link.setPrimaryFlat(true);
        link.setActive(true);
        userFlatRepository.save(link);
    }

    private void createComplaint(
            CommunityEntity community,
            FlatEntity flat,
            UserEntity user,
            String title,
            String description,
            String zone,
            ComplaintCategory category,
            ComplaintUrgency urgency
    ) {
        ComplaintEntity complaint = new ComplaintEntity();
        complaint.setCommunity(community);
        complaint.setFlat(flat);
        complaint.setCreatedBy(user);
        complaint.setTitle(title);
        complaint.setDescription(description);
        complaint.setLocationZone(zone);
        complaint.setCategory(category);
        complaint.setUrgency(urgency);
        complaint.setStatus(ComplaintStatus.OPEN);
        complaintRepository.save(complaint);
    }
}
