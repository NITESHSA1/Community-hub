package com.communityhub.health;

import org.springframework.stereotype.Service;

import java.time.Instant;

@Service
public class HealthService {

    public HealthResponse check() {
        return new HealthResponse("UP", "communityhub-backend", Instant.now());
    }
}
