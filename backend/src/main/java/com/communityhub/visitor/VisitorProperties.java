package com.communityhub.visitor;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class VisitorProperties {

    static final long MIN_TIMEOUT_SECONDS = 5;
    static final long MAX_TIMEOUT_SECONDS = 86400;
    static final long MIN_POLL_MS = 500;

    private final long approvalTimeoutSeconds;
    private final long expiryPollMs;

    public VisitorProperties(
            @Value("${app.visitor.approval-timeout-seconds:300}") long approvalTimeoutSeconds,
            @Value("${app.visitor.expiry-poll-ms:5000}") long expiryPollMs
    ) {
        if (approvalTimeoutSeconds < MIN_TIMEOUT_SECONDS || approvalTimeoutSeconds > MAX_TIMEOUT_SECONDS) {
            throw new IllegalStateException(
                    "app.visitor.approval-timeout-seconds must be between "
                            + MIN_TIMEOUT_SECONDS + " and " + MAX_TIMEOUT_SECONDS + "."
            );
        }
        if (expiryPollMs < MIN_POLL_MS) {
            throw new IllegalStateException(
                    "app.visitor.expiry-poll-ms must be at least " + MIN_POLL_MS + "."
            );
        }
        this.approvalTimeoutSeconds = approvalTimeoutSeconds;
        this.expiryPollMs = expiryPollMs;
    }

    public long approvalTimeoutSeconds() {
        return approvalTimeoutSeconds;
    }

    public long expiryPollMs() {
        return expiryPollMs;
    }
}
