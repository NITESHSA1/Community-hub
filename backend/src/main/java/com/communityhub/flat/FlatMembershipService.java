package com.communityhub.flat;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class FlatMembershipService {

    private final UserFlatRepository userFlatRepository;

    public FlatMembershipService(UserFlatRepository userFlatRepository) {
        this.userFlatRepository = userFlatRepository;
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
}
