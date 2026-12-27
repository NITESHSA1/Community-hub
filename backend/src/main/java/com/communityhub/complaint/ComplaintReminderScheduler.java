package com.communityhub.complaint;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ComplaintReminderScheduler {

    private static final Logger log = LoggerFactory.getLogger(ComplaintReminderScheduler.class);

    private final ComplaintReminderService reminderService;

    public ComplaintReminderScheduler(ComplaintReminderService reminderService) {
        this.reminderService = reminderService;
    }

    @Scheduled(fixedDelayString = "${app.complaint.reminder-poll-ms:60000}")
    public void runReminderSweep() {
        int reminded = reminderService.sendOverdueReminders();
        if (reminded > 0) {
            log.info("Sent overdue reminder notifications for {} complaint(s).", reminded);
        }
    }
}
