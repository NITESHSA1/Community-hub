package com.communityhub.complaint;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class ComplaintReminderProperties {

    static final int MIN_OVERDUE_HOURS = 1;
    static final int MAX_OVERDUE_HOURS = 720;
    static final long MIN_POLL_MS = 1000;

    private final int overdueHours;
    private final long reminderPollMs;

    public ComplaintReminderProperties(
            @Value("${app.complaint.overdue-hours:24}") int overdueHours,
            @Value("${app.complaint.reminder-poll-ms:60000}") long reminderPollMs
    ) {
        if (overdueHours < MIN_OVERDUE_HOURS || overdueHours > MAX_OVERDUE_HOURS) {
            throw new IllegalStateException(
                    "app.complaint.overdue-hours must be between "
                            + MIN_OVERDUE_HOURS + " and " + MAX_OVERDUE_HOURS + "."
            );
        }
        if (reminderPollMs < MIN_POLL_MS) {
            throw new IllegalStateException(
                    "app.complaint.reminder-poll-ms must be at least " + MIN_POLL_MS + "."
            );
        }
        this.overdueHours = overdueHours;
        this.reminderPollMs = reminderPollMs;
    }

    public int overdueHours() {
        return overdueHours;
    }

    public long reminderPollMs() {
        return reminderPollMs;
    }
}
