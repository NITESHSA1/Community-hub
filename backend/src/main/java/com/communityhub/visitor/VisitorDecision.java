package com.communityhub.visitor;

public enum VisitorDecision {
    APPROVE(VisitorStatus.APPROVED, "visitor.approved"),
    REJECT(VisitorStatus.REJECTED, "visitor.rejected");

    private final VisitorStatus targetStatus;
    private final String eventType;

    VisitorDecision(VisitorStatus targetStatus, String eventType) {
        this.targetStatus = targetStatus;
        this.eventType = eventType;
    }

    public VisitorStatus targetStatus() {
        return targetStatus;
    }

    public String eventType() {
        return eventType;
    }
}
