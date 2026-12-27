package com.communityhub.complaint;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface ComplaintRepository extends JpaRepository<ComplaintEntity, Long> {

    @EntityGraph(attributePaths = {"community", "flat", "createdBy"})
    @Query("SELECT c FROM ComplaintEntity c WHERE c.id = :id AND c.community.id = :communityId")
    Optional<ComplaintEntity> findDetailedByIdAndCommunityId(
            @Param("id") Long id,
            @Param("communityId") Long communityId
    );

    @EntityGraph(attributePaths = {"community", "flat", "createdBy"})
    @Query("""
            SELECT c FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.flat.id IN :flatIds
              AND (:status IS NULL OR c.status = :status)
              AND (:category IS NULL OR c.category = :category)
              AND (:urgency IS NULL OR c.urgency = :urgency)
            """)
    Page<ComplaintEntity> findByCommunityIdAndFlatIds(
            @Param("communityId") Long communityId,
            @Param("flatIds") Collection<Long> flatIds,
            @Param("status") ComplaintStatus status,
            @Param("category") ComplaintCategory category,
            @Param("urgency") ComplaintUrgency urgency,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"community", "flat", "createdBy"})
    @Query("""
            SELECT c FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND (:status IS NULL OR c.status = :status)
              AND (:category IS NULL OR c.category = :category)
              AND (:urgency IS NULL OR c.urgency = :urgency)
            """)
    Page<ComplaintEntity> findAllFilteredByCommunityId(
            @Param("communityId") Long communityId,
            @Param("status") ComplaintStatus status,
            @Param("category") ComplaintCategory category,
            @Param("urgency") ComplaintUrgency urgency,
            Pageable pageable
    );

    @Query("""
            SELECT COUNT(c) FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.createdAt >= :since
            """)
    long countTotalSince(
            @Param("communityId") Long communityId,
            @Param("since") Instant since
    );

    @Query("""
            SELECT c.category, COUNT(c) FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.createdAt >= :since
            GROUP BY c.category
            """)
    List<Object[]> countByCategorySince(
            @Param("communityId") Long communityId,
            @Param("since") Instant since
    );

    @Query("""
            SELECT c.status, COUNT(c) FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.createdAt >= :since
            GROUP BY c.status
            """)
    List<Object[]> countByStatusSince(
            @Param("communityId") Long communityId,
            @Param("since") Instant since
    );

    @Query("""
            SELECT c.urgency, COUNT(c) FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.createdAt >= :since
            GROUP BY c.urgency
            """)
    List<Object[]> countByUrgencySince(
            @Param("communityId") Long communityId,
            @Param("since") Instant since
    );

    @Query("""
            SELECT COUNT(c) FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.status IN :openStatuses
            """)
    long countOpenByCommunityId(
            @Param("communityId") Long communityId,
            @Param("openStatuses") Collection<ComplaintStatus> openStatuses
    );

    @EntityGraph(attributePaths = {"community", "flat", "createdBy"})
    @Query("""
            SELECT c FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND c.status IN :openStatuses
            ORDER BY
              CASE c.urgency
                WHEN com.communityhub.complaint.ComplaintUrgency.HIGH THEN 0
                WHEN com.communityhub.complaint.ComplaintUrgency.MEDIUM THEN 1
                ELSE 2
              END ASC,
              c.createdAt DESC,
              c.id DESC
            """)
    List<ComplaintEntity> findOpenByCommunityId(
            @Param("communityId") Long communityId,
            @Param("openStatuses") Collection<ComplaintStatus> openStatuses,
            Pageable pageable
    );
}
