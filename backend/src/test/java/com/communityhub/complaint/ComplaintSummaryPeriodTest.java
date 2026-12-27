package com.communityhub.complaint;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

class ComplaintSummaryPeriodTest {

    @Test
    void computesTodayWeekAndMonthBoundariesInCommunityTimezone() {
        // Sunday 2026-12-27 10:30:00Z -> ISO week starts Monday 2026-12-21, month starts 2026-12-01
        Instant now = Instant.parse("2026-12-27T10:30:00Z");
        ZoneId utc = ZoneId.of("UTC");

        assertThat(ComplaintService.computePeriodStart(now, utc, SummaryPeriod.TODAY))
                .isEqualTo(Instant.parse("2026-12-27T00:00:00Z"));
        assertThat(ComplaintService.computePeriodStart(now, utc, SummaryPeriod.WEEK))
                .isEqualTo(Instant.parse("2026-12-21T00:00:00Z"));
        assertThat(ComplaintService.computePeriodStart(now, utc, SummaryPeriod.MONTH))
                .isEqualTo(Instant.parse("2026-12-01T00:00:00Z"));

        // Non-UTC timezone rollover: 2026-12-31 20:00:00Z is already 2027-01-01 01:30:00 IST
        Instant nyeUtc = Instant.parse("2026-12-31T20:00:00Z");
        ZoneId ist = ZoneId.of("Asia/Kolkata");
        assertThat(ComplaintService.computePeriodStart(nyeUtc, ist, SummaryPeriod.TODAY))
                .isEqualTo(Instant.parse("2026-12-31T18:30:00Z"));
        assertThat(ComplaintService.computePeriodStart(nyeUtc, ist, SummaryPeriod.MONTH))
                .isEqualTo(Instant.parse("2026-12-31T18:30:00Z"));
    }
}
