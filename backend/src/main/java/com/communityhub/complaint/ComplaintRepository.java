package com.communityhub.complaint;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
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
            """)
    Page<ComplaintEntity> findByCommunityIdAndFlatIds(
            @Param("communityId") Long communityId,
            @Param("flatIds") Collection<Long> flatIds,
            @Param("status") ComplaintStatus status,
            @Param("category") ComplaintCategory category,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {"community", "flat", "createdBy"})
    @Query("""
            SELECT c FROM ComplaintEntity c
            WHERE c.community.id = :communityId
              AND (:status IS NULL OR c.status = :status)
              AND (:category IS NULL OR c.category = :category)
            """)
    Page<ComplaintEntity> findAllFilteredByCommunityId(
            @Param("communityId") Long communityId,
            @Param("status") ComplaintStatus status,
            @Param("category") ComplaintCategory category,
            Pageable pageable
    );
}
