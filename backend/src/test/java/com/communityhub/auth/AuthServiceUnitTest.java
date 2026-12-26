package com.communityhub.auth;

import com.communityhub.common.ApiException;
import com.communityhub.flat.FlatMembershipService;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AuthServiceUnitTest {

    @Test
    void loginRunsPasswordCheckEvenWhenEmailIsUnknownOrInactive() {
        UserRepository userRepository = mock(UserRepository.class);
        PasswordEncoder passwordEncoder = mock(PasswordEncoder.class);
        JwtService jwtService = mock(JwtService.class);
        FlatMembershipService flatMembershipService = mock(FlatMembershipService.class);
        LoginRateLimiter rateLimiter = new LoginRateLimiter(10, 60);

        when(passwordEncoder.encode(anyString())).thenReturn("DUMMY_HASH");
        when(userRepository.findByEmailIgnoreCase("missing@example.test")).thenReturn(Optional.empty());

        UserEntity inactive = new UserEntity();
        inactive.setEmail("inactive@example.test");
        inactive.setPasswordHash("REAL_HASH");
        inactive.setActive(false);
        when(userRepository.findByEmailIgnoreCase("inactive@example.test")).thenReturn(Optional.of(inactive));

        AuthService authService = new AuthService(
                userRepository,
                passwordEncoder,
                jwtService,
                flatMembershipService,
                rateLimiter
        );

        assertThatThrownBy(() -> authService.login(new LoginRequest("missing@example.test", "secret"), "127.0.0.1"))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> authService.login(new LoginRequest("inactive@example.test", "secret"), "127.0.0.1"))
                .isInstanceOf(ApiException.class);

        verify(passwordEncoder, times(2)).matches(eq("secret"), eq("DUMMY_HASH"));
    }
}
