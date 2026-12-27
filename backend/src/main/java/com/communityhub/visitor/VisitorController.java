package com.communityhub.visitor;

import com.communityhub.auth.AuthenticatedUser;
import com.communityhub.common.PageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/visitors")
public class VisitorController {

    private final VisitorService visitorService;

    public VisitorController(VisitorService visitorService) {
        this.visitorService = visitorService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('GUARD')")
    public VisitorDto create(
            @AuthenticationPrincipal AuthenticatedUser principal,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateVisitorRequest request
    ) {
        return visitorService.createVisitor(principal, request, idempotencyKey);
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('GUARD', 'RESIDENT')")
    public PageResponse<VisitorDto> list(
            @AuthenticationPrincipal AuthenticatedUser principal,
            @RequestParam(required = false) VisitorStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return visitorService.listVisitors(principal, status, page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('GUARD', 'RESIDENT')")
    public VisitorDto getById(
            @AuthenticationPrincipal AuthenticatedUser principal,
            @PathVariable Long id
    ) {
        return visitorService.getVisitor(principal, id);
    }

    @PatchMapping("/{id}/decision")
    @PreAuthorize("hasRole('RESIDENT')")
    public VisitorDto decide(
            @AuthenticationPrincipal AuthenticatedUser principal,
            @PathVariable Long id,
            @Valid @RequestBody VisitorDecisionRequest request
    ) {
        return visitorService.decideVisitor(principal, id, request);
    }
}
