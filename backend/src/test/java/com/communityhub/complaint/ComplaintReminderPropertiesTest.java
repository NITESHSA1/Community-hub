package com.communityhub.complaint;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ComplaintReminderPropertiesTest {

    @Test
    void acceptsValidBounds() {
        ComplaintReminderProperties min = new ComplaintReminderProperties(1, 1000);
        assertThat(min.overdueHours()).isEqualTo(1);
        assertThat(min.reminderPollMs()).isEqualTo(1000);

        ComplaintReminderProperties max = new ComplaintReminderProperties(720, 60000);
        assertThat(max.overdueHours()).isEqualTo(720);
        assertThat(max.reminderPollMs()).isEqualTo(60000);
    }

    @Test
    void rejectsInvalidOverdueHours() {
        assertThatThrownBy(() -> new ComplaintReminderProperties(0, 60000))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("overdue-hours");

        assertThatThrownBy(() -> new ComplaintReminderProperties(-5, 60000))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("overdue-hours");

        assertThatThrownBy(() -> new ComplaintReminderProperties(721, 60000))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("overdue-hours");
    }

    @Test
    void rejectsInvalidReminderPollMs() {
        assertThatThrownBy(() -> new ComplaintReminderProperties(24, 0))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("reminder-poll-ms");

        assertThatThrownBy(() -> new ComplaintReminderProperties(24, -100))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("reminder-poll-ms");

        assertThatThrownBy(() -> new ComplaintReminderProperties(24, 999))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("reminder-poll-ms");
    }
}
