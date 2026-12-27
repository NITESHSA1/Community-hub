package com.communityhub.flat;

import com.communityhub.auth.Role;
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

    @Query("""
            SELECT DISTINCT uf.user.id FROM UserFlatEntity uf
            WHERE uf.flat.id = :flatId
              AND uf.flat.community.id = :communityId
              AND uf.user.community.id = :communityId
              AND uf.user.role = :role
              AND uf.user.active = true
              AND uf.active = true
            ORDER BY uf.user.id ASC
            """)
    List<Long> findActiveUserIdsByFlatIdAndCommunityIdAndRole(
            @Param("flatId") Long flatId,
            @Param("communityId") Long communityId,
            @Param("role") Role role
    );
}
