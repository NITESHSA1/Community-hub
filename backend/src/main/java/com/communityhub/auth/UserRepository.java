package com.communityhub.auth;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<UserEntity, Long> {

    @EntityGraph(attributePaths = {"community"})
    Optional<UserEntity> findByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = {"community"})
    Optional<UserEntity> findByIdAndCommunity_Id(Long id, Long communityId);

    @EntityGraph(attributePaths = {"community"})
    List<UserEntity> findByCommunity_IdAndRoleAndActiveTrueOrderByIdAsc(Long communityId, Role role);
}
