CREATE TABLE announcements (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    community_id BIGINT NOT NULL,
    created_by_user_id BIGINT NOT NULL,
    title VARCHAR(140) NOT NULL,
    body TEXT NOT NULL,
    category VARCHAR(24) NOT NULL DEFAULT 'GENERAL',
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_announcements_community FOREIGN KEY (community_id) REFERENCES communities (id),
    CONSTRAINT fk_announcements_creator FOREIGN KEY (created_by_user_id) REFERENCES users (id),
    CONSTRAINT chk_announcements_category CHECK (
        category IN ('GENERAL', 'MAINTENANCE', 'MEETING', 'EMERGENCY')
    )
);

CREATE INDEX idx_announcements_community_created
    ON announcements (community_id, created_at, id);
