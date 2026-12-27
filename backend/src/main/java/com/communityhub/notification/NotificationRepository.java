package com.communityhub.notification;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface NotificationRepository extends JpaRepository<NotificationEntity, Long> {

    @Query("""
            SELECT n FROM NotificationEntity n
            WHERE n.community.id = :communityId
              AND n.recipientUser.id = :recipientUserId
              AND (:unreadOnly = false OR n.read = false)
            """)
    Page<NotificationEntity> findByRecipient(
            @Param("communityId") Long communityId,
            @Param("recipientUserId") Long recipientUserId,
            @Param("unreadOnly") boolean unreadOnly,
            Pageable pageable
    );

    long countByCommunity_IdAndRecipientUser_IdAndReadFalse(Long communityId, Long recipientUserId);

    Optional<NotificationEntity> findByIdAndCommunity_IdAndRecipientUser_Id(
            Long id,
            Long communityId,
            Long recipientUserId
    );

    boolean existsByRecipientUser_IdAndDedupeKey(Long recipientUserId, String dedupeKey);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            UPDATE NotificationEntity n
            SET n.read = true, n.readAt = :now
            WHERE n.community.id = :communityId
              AND n.recipientUser.id = :recipientUserId
              AND n.read = false
            """)
    int markAllReadForRecipient(
            @Param("communityId") Long communityId,
            @Param("recipientUserId") Long recipientUserId,
            @Param("now") Instant now
    );
}
