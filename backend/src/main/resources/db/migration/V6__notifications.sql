CREATE TABLE notifications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    community_id BIGINT NOT NULL,
    recipient_user_id BIGINT NOT NULL,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(140) NOT NULL,
    message VARCHAR(500) NOT NULL,
    reference_type VARCHAR(30) NULL,
    reference_id BIGINT NULL,
    dedupe_key VARCHAR(120) NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_notifications_community FOREIGN KEY (community_id) REFERENCES communities (id),
    CONSTRAINT fk_notifications_recipient FOREIGN KEY (recipient_user_id) REFERENCES users (id),
    CONSTRAINT uk_notifications_recipient_dedupe UNIQUE (recipient_user_id, dedupe_key),
    CONSTRAINT chk_notifications_type CHECK (
        type IN (
            'COMPLAINT_CREATED',
            'COMPLAINT_STATUS_CHANGED',
            'COMPLAINT_OVERDUE_REMINDER',
            'VISITOR_REQUESTED'
        )
    ),
    CONSTRAINT chk_notifications_ref_type CHECK (
        reference_type IS NULL OR reference_type IN ('COMPLAINT', 'VISITOR')
    )
);

CREATE INDEX idx_notifications_recipient_created
    ON notifications (community_id, recipient_user_id, created_at, id);

CREATE INDEX idx_notifications_recipient_unread
    ON notifications (community_id, recipient_user_id, is_read);

ALTER TABLE complaints
    ADD COLUMN overdue_reminded_at DATETIME(3) NULL;

CREATE INDEX idx_complaints_overdue_scan
    ON complaints (status, overdue_reminded_at, created_at);
