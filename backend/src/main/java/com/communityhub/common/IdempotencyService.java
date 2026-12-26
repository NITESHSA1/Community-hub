package com.communityhub.common;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.regex.Pattern;

@Service
public class IdempotencyService {

    private static final Pattern SAFE_KEY = Pattern.compile("^[a-zA-Z0-9._:-]{1,100}$");
    private static final Duration DEFAULT_TTL = Duration.ofMinutes(10);

    private final IdempotencyKeyRepository repository;
    private final ObjectMapper objectMapper;

    public IdempotencyService(IdempotencyKeyRepository repository, ObjectMapper objectMapper) {
        this.repository = repository;
        this.objectMapper = objectMapper;
    }

    public String validateKey(String rawKey) {
        if (rawKey == null || rawKey.isBlank()) {
            return null;
        }
        String trimmed = rawKey.trim();
        if (!SAFE_KEY.matcher(trimmed).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "INVALID_IDEMPOTENCY_KEY",
                    "Idempotency-Key must be 1-100 characters matching [a-zA-Z0-9._:-]"
            );
        }
        return trimmed;
    }

    @Transactional(readOnly = true)
    public <T> Optional<T> findCachedResponse(String key, Long userId, String endpoint, Class<T> type) {
        if (key == null) {
            return Optional.empty();
        }
        return repository.findByIdempotencyKeyAndUserIdAndEndpoint(key, userId, endpoint)
                .filter(entry -> entry.getExpiresAt().isAfter(Instant.now()))
                .map(entry -> {
                    try {
                        return objectMapper.readValue(entry.getResponseBody(), type);
                    } catch (JsonProcessingException ex) {
                        throw new IllegalStateException("Failed to deserialize cached idempotent response", ex);
                    }
                });
    }

    @Transactional
    public void saveResponse(String key, Long userId, Long communityId, String endpoint, int status, Object body) {
        if (key == null) {
            return;
        }
        Optional<IdempotencyKeyEntity> existing = repository.findByIdempotencyKeyAndUserIdAndEndpoint(key, userId, endpoint);
        IdempotencyKeyEntity entity = existing.orElseGet(IdempotencyKeyEntity::new);
        entity.setIdempotencyKey(key);
        entity.setUserId(userId);
        entity.setCommunityId(communityId);
        entity.setEndpoint(endpoint);
        entity.setResponseStatus(status);
        try {
            entity.setResponseBody(objectMapper.writeValueAsString(body));
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Failed to serialize idempotent response", ex);
        }
        entity.setExpiresAt(Instant.now().plus(DEFAULT_TTL));
        repository.save(entity);
    }
}
