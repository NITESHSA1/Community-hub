package com.communityhub.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.Profiles;

import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;

public class TestJwtSecretPostProcessor implements EnvironmentPostProcessor {

    private static final String GENERATED_TEST_SECRET = generateSecret();

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        if (!environment.acceptsProfiles(Profiles.of("test"))) {
            return;
        }
        String existing = environment.getProperty("app.jwt.secret");
        if (existing == null || existing.isBlank()) {
            environment.getPropertySources().addFirst(
                    new MapPropertySource("testJwtSecret", Map.of("app.jwt.secret", GENERATED_TEST_SECRET))
            );
        }
    }

    private static String generateSecret() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getEncoder().encodeToString(bytes);
    }
}
