package com.communityhub.announcement;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AnnouncementRepository extends JpaRepository<AnnouncementEntity, Long> {

    @EntityGraph(attributePaths = {"community", "createdBy"})
    @Query("""
            SELECT a FROM AnnouncementEntity a
            WHERE a.community.id = :communityId
            ORDER BY
              CASE WHEN a.category = com.communityhub.announcement.AnnouncementCategory.EMERGENCY THEN 0 ELSE 1 END ASC,
              a.createdAt DESC,
              a.id DESC
            """)
    Page<AnnouncementEntity> findByCommunityIdOrdered(
            @Param("communityId") Long communityId,
            Pageable pageable
    );
}
