package com.communityhub.flat;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface UserFlatRepository extends JpaRepository<UserFlatEntity, Long> {

    @Query("""
            SELECT uf FROM UserFlatEntity uf
            JOIN FETCH uf.flat f
            WHERE uf.user.id = :userId
              AND uf.user.community.id = :communityId
              AND f.community.id = :communityId
              AND uf.active = true
            ORDER BY uf.primaryFlat DESC, uf.id ASC
            """)
    List<UserFlatEntity> findActiveByUserIdAndCommunityIdWithFlat(
            @Param("userId") Long userId,
            @Param("communityId") Long communityId
    );
}
