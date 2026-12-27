CREATE TABLE visitors (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    community_id BIGINT NOT NULL,
    flat_id BIGINT NOT NULL,
    visitor_name VARCHAR(120) NOT NULL,
    purpose VARCHAR(120) NOT NULL,
    status VARCHAR(24) NOT NULL,
    logged_by_guard_id BIGINT NOT NULL,
    decided_by_user_id BIGINT NULL,
    decided_at DATETIME(3) NULL,
    expires_at DATETIME(3) NOT NULL,
    expired_at DATETIME(3) NULL,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_visitors_community FOREIGN KEY (community_id) REFERENCES communities (id),
    CONSTRAINT fk_visitors_flat FOREIGN KEY (flat_id) REFERENCES flats (id),
    CONSTRAINT fk_visitors_guard FOREIGN KEY (logged_by_guard_id) REFERENCES users (id),
    CONSTRAINT fk_visitors_decided_by FOREIGN KEY (decided_by_user_id) REFERENCES users (id),
    CONSTRAINT chk_visitors_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED_NO_REPLY'))
);

CREATE INDEX idx_visitors_community_flat_created ON visitors (community_id, flat_id, created_at);
CREATE INDEX idx_visitors_community_created ON visitors (community_id, created_at);
CREATE INDEX idx_visitors_status_expires ON visitors (status, expires_at);
