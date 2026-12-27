package com.communityhub.flat;

import com.communityhub.auth.Role;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

@Service
public class FlatMembershipService {

    private static final String INACTIVE_STATUS = "INACTIVE";

    private final UserFlatRepository userFlatRepository;
    private final FlatRepository flatRepository;

    public FlatMembershipService(UserFlatRepository userFlatRepository, FlatRepository flatRepository) {
        this.userFlatRepository = userFlatRepository;
        this.flatRepository = flatRepository;
    }

    @Transactional(readOnly = true)
    public List<FlatEntity> getActiveFlatsForUser(Long userId, Long communityId) {
        return userFlatRepository.findActiveByUserIdAndCommunityIdWithFlat(userId, communityId)
                .stream()
                .map(UserFlatEntity::getFlat)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Long> getActiveFlatIdsForUser(Long userId, Long communityId) {
        return getActiveFlatsForUser(userId, communityId).stream()
                .map(FlatEntity::getId)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Long> getActiveResidentUserIdsForFlat(Long flatId, Long communityId) {
        return userFlatRepository.findActiveUserIdsByFlatIdAndCommunityIdAndRole(
                flatId,
                communityId,
                Role.RESIDENT
        );
    }

    @Transactional(readOnly = true)
    public List<FlatEntity> getActiveFlatsInCommunity(Long communityId) {
        return flatRepository.findByCommunity_IdAndStatusNotOrderByTowerCodeAscFlatNumberAsc(
                communityId,
                INACTIVE_STATUS
        );
    }

    @Transactional(readOnly = true)
    public Optional<FlatEntity> findActiveFlatInCommunity(Long flatId, Long communityId) {
        return flatRepository.findByIdAndCommunity_IdAndStatusNot(flatId, communityId, INACTIVE_STATUS);
    }
}

