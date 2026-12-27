package com.communityhub.visitor;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class VisitorPropertiesTest {

    @Test
    void acceptsValidTimeoutAndPollIntervalBounds() {
        VisitorProperties defaults = new VisitorProperties(300, 5000);
        assertThat(defaults.approvalTimeoutSeconds()).isEqualTo(300);
        assertThat(defaults.expiryPollMs()).isEqualTo(5000);

        VisitorProperties minBounds = new VisitorProperties(5, 500);
        assertThat(minBounds.approvalTimeoutSeconds()).isEqualTo(5);
        assertThat(minBounds.expiryPollMs()).isEqualTo(500);

        VisitorProperties maxTimeout = new VisitorProperties(86400, 60000);
        assertThat(maxTimeout.approvalTimeoutSeconds()).isEqualTo(86400);
    }

    @Test
    void rejectsZeroNegativeAndOutOfRangeValues() {
        assertThatThrownBy(() -> new VisitorProperties(0, 5000))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("approval-timeout-seconds");
        assertThatThrownBy(() -> new VisitorProperties(-10, 5000))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new VisitorProperties(4, 5000))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new VisitorProperties(86401, 5000))
                .isInstanceOf(IllegalStateException.class);

        assertThatThrownBy(() -> new VisitorProperties(300, 0))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("expiry-poll-ms");
        assertThatThrownBy(() -> new VisitorProperties(300, -1))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new VisitorProperties(300, 499))
                .isInstanceOf(IllegalStateException.class);
    }
}
