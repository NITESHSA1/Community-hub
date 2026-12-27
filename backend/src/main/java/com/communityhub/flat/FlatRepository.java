package com.communityhub.flat;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface FlatRepository extends JpaRepository<FlatEntity, Long> {

    List<FlatEntity> findByCommunity_IdAndStatusNotOrderByTowerCodeAscFlatNumberAsc(
            Long communityId,
            String excludedStatus
    );

    Optional<FlatEntity> findByIdAndCommunity_IdAndStatusNot(
            Long id,
            Long communityId,
            String excludedStatus
    );
}

