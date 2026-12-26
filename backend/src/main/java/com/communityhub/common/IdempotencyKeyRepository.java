package com.communityhub.common;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKeyEntity, Long> {
    Optional<IdempotencyKeyEntity> findByIdempotencyKeyAndUserIdAndEndpoint(
            String idempotencyKey,
            Long userId,
            String endpoint
    );
}
