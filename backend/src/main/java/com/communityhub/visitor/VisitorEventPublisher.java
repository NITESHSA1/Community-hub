package com.communityhub.visitor;

public interface VisitorEventPublisher {
    void publish(String eventType, VisitorDto visitor);
}
