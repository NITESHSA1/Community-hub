package com.communityhub.auth;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class LoginRateLimiter {

    private final int maxAttempts;
    private final Duration window;
    private final Map<String, WindowCounter> counters = new ConcurrentHashMap<>();

    public LoginRateLimiter(
            @Value("${app.auth.login-rate-limit.max-attempts:10}") int maxAttempts,
            @Value("${app.auth.login-rate-limit.window-seconds:60}") long windowSeconds
    ) {
        if (maxAttempts <= 0 || windowSeconds <= 0) {
            throw new IllegalStateException("Login rate limit max-attempts and window-seconds must be positive.");
        }
        this.maxAttempts = maxAttempts;
        this.window = Duration.ofSeconds(windowSeconds);
    }

    public boolean tryAcquire(String key) {
        Instant now = Instant.now();
        WindowCounter counter = counters.compute(key, (k, existing) -> {
            if (existing == null || now.isAfter(existing.windowStart.plus(window))) {
                return new WindowCounter(now, 1);
            }
            return new WindowCounter(existing.windowStart, existing.count + 1);
        });
        return counter.count <= maxAttempts;
    }

    public long getWindowSeconds() {
        return window.toSeconds();
    }

    public void reset() {
        counters.clear();
    }

    private record WindowCounter(Instant windowStart, int count) {
    }
}
