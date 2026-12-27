package com.communityhub.visitor;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Component
public class StompVisitorEventPublisher implements VisitorEventPublisher {

    private final SimpMessagingTemplate messagingTemplate;
    private final Clock clock;

    public StompVisitorEventPublisher(SimpMessagingTemplate messagingTemplate, Clock clock) {
        this.messagingTemplate = messagingTemplate;
        this.clock = clock;
    }

    @Override
    public void publish(String eventType, VisitorDto visitor) {
        VisitorEventDto envelope = new VisitorEventDto(
                "evt-" + UUID.randomUUID(),
                eventType,
                1,
                Instant.now(clock),
                visitor
        );
        messagingTemplate.convertAndSend("/topic/flats/" + visitor.flatId() + "/visitors", envelope);
        messagingTemplate.convertAndSend("/topic/gates/" + visitor.communityId() + "/visitors", envelope);
    }
}
