package com.communityhub.visitor;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class VisitorExpiryScheduler {

    private static final Logger log = LoggerFactory.getLogger(VisitorExpiryScheduler.class);

    private final VisitorService visitorService;

    public VisitorExpiryScheduler(VisitorService visitorService) {
        this.visitorService = visitorService;
    }

    @Scheduled(fixedDelayString = "${app.visitor.expiry-poll-ms:5000}")
    public void runExpirySweep() {
        int expired = visitorService.expireOverdueVisitors();
        if (expired > 0) {
            log.info("Expired {} unanswered visitor request(s).", expired);
        }
    }
}
