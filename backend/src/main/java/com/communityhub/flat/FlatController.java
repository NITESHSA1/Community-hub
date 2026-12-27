package com.communityhub.flat;

import com.communityhub.auth.AuthenticatedUser;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1/flats")
public class FlatController {

    private final FlatMembershipService flatMembershipService;

    public FlatController(FlatMembershipService flatMembershipService) {
        this.flatMembershipService = flatMembershipService;
    }

    @GetMapping
    @PreAuthorize("hasRole('GUARD')")
    public List<FlatOptionDto> listForGuard(@AuthenticationPrincipal AuthenticatedUser principal) {
        return flatMembershipService.getActiveFlatsInCommunity(principal.communityId())
                .stream()
                .map(flat -> new FlatOptionDto(
                        flat.getId(),
                        flat.getTowerCode(),
                        flat.getFlatNumber(),
                        flat.displayLabel()
                ))
                .toList();
    }
}
