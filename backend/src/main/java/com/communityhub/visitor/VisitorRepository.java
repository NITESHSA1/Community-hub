package com.communityhub.visitor;

import com.communityhub.auth.UserEntity;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface VisitorRepository extends JpaRepository<VisitorEntity, Long> {

    @Query(
            value = """
                    SELECT v FROM VisitorEntity v
                    JOIN FETCH v.flat f
                    JOIN FETCH v.community c
                    WHERE c.id = :communityId
                      AND (:status IS NULL OR v.status = :status)
                    """,
            countQuery = """
                    SELECT COUNT(v) FROM VisitorEntity v
                    WHERE v.community.id = :communityId
                      AND (:status IS NULL OR v.status = :status)
                    """
    )
    Page<VisitorEntity> findAllByCommunityIdAndStatus(
            @Param("communityId") Long communityId,
            @Param("status") VisitorStatus status,
            Pageable pageable
    );

    @Query(
            value = """
                    SELECT v FROM VisitorEntity v
                    JOIN FETCH v.flat f
                    JOIN FETCH v.community c
                    WHERE c.id = :communityId
                      AND f.id IN :flatIds
                      AND (:status IS NULL OR v.status = :status)
                    """,
            countQuery = """
                    SELECT COUNT(v) FROM VisitorEntity v
                    WHERE v.community.id = :communityId
                      AND v.flat.id IN :flatIds
                      AND (:status IS NULL OR v.status = :status)
                    """
    )
    Page<VisitorEntity> findByCommunityIdAndFlatIds(
            @Param("communityId") Long communityId,
            @Param("flatIds") List<Long> flatIds,
            @Param("status") VisitorStatus status,
            Pageable pageable
    );

    @Query("""
            SELECT v FROM VisitorEntity v
            JOIN FETCH v.flat f
            JOIN FETCH v.community c
            WHERE v.id = :id
              AND c.id = :communityId
            """)
    Optional<VisitorEntity> findDetailedByIdAndCommunityId(
            @Param("id") Long id,
            @Param("communityId") Long communityId
    );

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE VisitorEntity v
            SET v.status = :newStatus,
                v.decidedBy = :decidedBy,
                v.decidedAt = :now,
                v.updatedAt = :now,
                v.version = v.version + 1
            WHERE v.id = :id
              AND v.community.id = :communityId
              AND v.status = :pendingStatus
              AND v.expiresAt > :now
            """)
    int decideIfPendingAndNotExpired(
            @Param("id") Long id,
            @Param("communityId") Long communityId,
            @Param("pendingStatus") VisitorStatus pendingStatus,
            @Param("newStatus") VisitorStatus newStatus,
            @Param("decidedBy") UserEntity decidedBy,
            @Param("now") Instant now
    );

    @Query("""
            SELECT v.id FROM VisitorEntity v
            WHERE v.status = :pendingStatus
              AND v.expiresAt <= :now
            ORDER BY v.expiresAt ASC, v.id ASC
            """)
    List<Long> findOverduePendingIds(
            @Param("pendingStatus") VisitorStatus pendingStatus,
            @Param("now") Instant now,
            Pageable pageable
    );

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("""
            UPDATE VisitorEntity v
            SET v.status = :expiredStatus,
                v.expiredAt = :now,
                v.updatedAt = :now,
                v.version = v.version + 1
            WHERE v.id = :id
              AND v.status = :pendingStatus
              AND v.expiresAt <= :now
            """)
    int expireIfPendingAndOverdue(
            @Param("id") Long id,
            @Param("pendingStatus") VisitorStatus pendingStatus,
            @Param("expiredStatus") VisitorStatus expiredStatus,
            @Param("now") Instant now
    );
}
