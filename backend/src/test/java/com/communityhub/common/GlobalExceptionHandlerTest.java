package com.communityhub.common;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

    @Test
    void handleGenericLogsCorrelationIdAndReturnsStandard500WithoutLeakingDetails() {
        Logger logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        ListAppender<ILoggingEvent> appender = new ListAppender<>();
        appender.start();
        logger.addAppender(appender);
        try {
            GlobalExceptionHandler handler = new GlobalExceptionHandler();
            MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/boom");
            request.setAttribute(CorrelationIdFilter.ATTR, "corr-12345");

            ResponseEntity<ErrorResponse> response = handler.handleGeneric(
                    new RuntimeException("Sensitive internal DB failure"),
                    request
            );

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
            assertThat(response.getBody()).isNotNull();
            assertThat(response.getBody().error()).isEqualTo("INTERNAL_ERROR");
            assertThat(response.getBody().message()).doesNotContain("Sensitive internal DB failure");
            assertThat(response.getBody().correlationId()).isEqualTo("corr-12345");

            assertThat(appender.list).anySatisfy(event -> {
                assertThat(event.getLevel()).isEqualTo(Level.ERROR);
                assertThat(event.getFormattedMessage()).contains("corr-12345").contains("/api/v1/boom");
                assertThat(event.getThrowableProxy().getMessage()).isEqualTo("Sensitive internal DB failure");
            });
        } finally {
            logger.detachAppender(appender);
            appender.stop();
        }
    }
}
