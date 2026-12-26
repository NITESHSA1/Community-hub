package com.communityhub.common;

import com.communityhub.auth.UserRepository;
import com.communityhub.community.CommunityEntity;
import com.communityhub.community.CommunityRepository;
import com.communityhub.complaint.ComplaintRepository;
import com.communityhub.flat.FlatRepository;
import com.communityhub.flat.UserFlatRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DevDataSeederTest {

    @Test
    void skipsWhenPasswordBlankOrUsersAlreadyExist() {
        CommunityRepository communityRepo = mock(CommunityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        FlatRepository flatRepo = mock(FlatRepository.class);
        UserFlatRepository userFlatRepo = mock(UserFlatRepository.class);
        ComplaintRepository complaintRepo = mock(ComplaintRepository.class);
        PasswordEncoder encoder = mock(PasswordEncoder.class);

        when(userRepo.count()).thenReturn(0L);
        new DevDataSeeder(communityRepo, userRepo, flatRepo, userFlatRepo, complaintRepo, encoder, "").run();
        verify(userRepo, never()).save(any());

        when(userRepo.count()).thenReturn(4L);
        new DevDataSeeder(communityRepo, userRepo, flatRepo, userFlatRepo, complaintRepo, encoder, "pw").run();
        verify(userRepo, never()).save(any());
    }

    @Test
    void seedsDefaultCommunityFlatsUsersAndComplaintsWhenConfigured() {
        CommunityRepository communityRepo = mock(CommunityRepository.class);
        UserRepository userRepo = mock(UserRepository.class);
        FlatRepository flatRepo = mock(FlatRepository.class);
        UserFlatRepository userFlatRepo = mock(UserFlatRepository.class);
        ComplaintRepository complaintRepo = mock(ComplaintRepository.class);
        PasswordEncoder encoder = mock(PasswordEncoder.class);

        CommunityEntity community = new CommunityEntity();
        community.setName("Default Community");
        when(userRepo.count()).thenReturn(0L);
        when(communityRepo.findByName("Default Community")).thenReturn(Optional.of(community));
        when(encoder.encode("demo-pw")).thenReturn("HASH");
        when(flatRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(userRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));

        new DevDataSeeder(communityRepo, userRepo, flatRepo, userFlatRepo, complaintRepo, encoder, "demo-pw").run();

        verify(flatRepo, times(2)).save(any());
        verify(userRepo, times(4)).save(any());
        verify(userFlatRepo, times(2)).save(any());
        verify(complaintRepo, times(2)).save(any());
    }
}
