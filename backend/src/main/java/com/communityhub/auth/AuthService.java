package com.communityhub.auth;

import com.communityhub.common.ApiException;
import com.communityhub.flat.FlatEntity;
import com.communityhub.flat.FlatMembershipService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final FlatMembershipService flatMembershipService;
    private final LoginRateLimiter loginRateLimiter;
    private final String dummyPasswordHash;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            FlatMembershipService flatMembershipService,
            LoginRateLimiter loginRateLimiter
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.flatMembershipService = flatMembershipService;
        this.loginRateLimiter = loginRateLimiter;
        this.dummyPasswordHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request, String clientIp) {
        String normalizedEmail = request.email().trim().toLowerCase();
        String rateKey = (clientIp != null && !clientIp.isBlank() ? clientIp : "unknown") + "|" + normalizedEmail;
        if (!loginRateLimiter.tryAcquire(rateKey)) {
            throw new ApiException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "TOO_MANY_REQUESTS",
                    "Too many login attempts. Please try again later."
            );
        }

        Optional<UserEntity> userOpt = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .filter(UserEntity::isActive);

        if (userOpt.isEmpty()) {
            // Equalise BCrypt cost so unknown/inactive emails do not fail faster than wrong passwords.
            passwordEncoder.matches(request.password(), dummyPasswordHash);
            throw invalidCredentials();
        }

        UserEntity user = userOpt.get();
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw invalidCredentials();
        }

        String token = jwtService.issueToken(user);
        return new LoginResponse(token, "Bearer", jwtService.getExpirationSeconds(), toSummary(user));
    }

    @Transactional(readOnly = true)
    public UserSummaryDto getCurrentUser(AuthenticatedUser principal) {
        UserEntity user = userRepository.findByIdAndCommunity_Id(principal.userId(), principal.communityId())
                .filter(UserEntity::isActive)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Account is not active"));
        return toSummary(user);
    }

    @Transactional(readOnly = true)
    public Optional<AuthenticatedUser> resolveActivePrincipal(Long userId, Long communityId) {
        return userRepository.findByIdAndCommunity_Id(userId, communityId)
                .filter(UserEntity::isActive)
                .map(user -> new AuthenticatedUser(
                        user.getId(),
                        user.getCommunity().getId(),
                        user.getEmail(),
                        user.getRole()
                ));
    }

    @Transactional(readOnly = true)
    public UserEntity getActiveUserReference(Long userId, Long communityId) {
        return userRepository.findByIdAndCommunity_Id(userId, communityId)
                .filter(UserEntity::isActive)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "User not found"));
    }

    @Transactional(readOnly = true)
    public List<UserEntity> getActiveUsersByRole(Long communityId, Role role) {
        return userRepository.findByCommunity_IdAndRoleAndActiveTrueOrderByIdAsc(communityId, role);
    }

    public long getLoginRateLimitWindowSeconds() {
        return loginRateLimiter.getWindowSeconds();
    }

    private UserSummaryDto toSummary(UserEntity user) {
        List<FlatEntity> flats = flatMembershipService.getActiveFlatsForUser(user.getId(), user.getCommunity().getId());
        List<Long> flatIds = flats.stream().map(FlatEntity::getId).toList();
        List<String> flatLabels = flats.stream().map(FlatEntity::displayLabel).toList();
        return new UserSummaryDto(
                user.getId(),
                user.getCommunity().getId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                flatIds,
                flatLabels
        );
    }

    private ApiException invalidCredentials() {
        return new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Invalid email or password");
    }
}
