CREATE TABLE communities (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    timezone VARCHAR(60) NOT NULL DEFAULT 'UTC',
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT uk_communities_name UNIQUE (name)
);

INSERT INTO communities (name, timezone, created_at)
VALUES ('Default Community', 'UTC', CURRENT_TIMESTAMP(3));

ALTER TABLE users ADD COLUMN community_id BIGINT;
UPDATE users SET community_id = (SELECT MIN(id) FROM communities) WHERE community_id IS NULL;
ALTER TABLE users MODIFY COLUMN community_id BIGINT NOT NULL;
ALTER TABLE users ADD CONSTRAINT fk_users_community FOREIGN KEY (community_id) REFERENCES communities (id);
CREATE INDEX idx_users_community_id ON users (community_id);

ALTER TABLE flats ADD COLUMN community_id BIGINT;
UPDATE flats SET community_id = (SELECT MIN(id) FROM communities) WHERE community_id IS NULL;
ALTER TABLE flats MODIFY COLUMN community_id BIGINT NOT NULL;
ALTER TABLE flats ADD CONSTRAINT fk_flats_community FOREIGN KEY (community_id) REFERENCES communities (id);
ALTER TABLE flats DROP INDEX uk_flats_tower_number;
ALTER TABLE flats ADD CONSTRAINT uk_flats_community_tower_number UNIQUE (community_id, tower_code, flat_number);
CREATE INDEX idx_flats_community_id ON flats (community_id);
ALTER TABLE flats ADD CONSTRAINT chk_flats_status CHECK (status IN ('OCCUPIED', 'VACANT', 'INACTIVE'));

ALTER TABLE complaints ADD COLUMN community_id BIGINT;
UPDATE complaints SET community_id = (SELECT MIN(id) FROM communities) WHERE community_id IS NULL;
ALTER TABLE complaints MODIFY COLUMN community_id BIGINT NOT NULL;
ALTER TABLE complaints ADD CONSTRAINT fk_complaints_community FOREIGN KEY (community_id) REFERENCES communities (id);
CREATE INDEX idx_complaints_community_flat_created ON complaints (community_id, flat_id, created_at);
CREATE INDEX idx_complaints_community_status_category ON complaints (community_id, status, category);
ALTER TABLE complaints ADD CONSTRAINT chk_complaints_category CHECK (
    category IN (
        'UNCATEGORISED',
        'PLUMBING',
        'ELECTRICAL',
        'LIFT_ELEVATOR',
        'HOUSEKEEPING',
        'PARKING_SECURITY',
        'AMENITIES',
        'BILLING_ADMIN'
    )
);
ALTER TABLE complaints ADD CONSTRAINT chk_complaints_status CHECK (
    status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')
);

CREATE TABLE idempotency_keys (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    idempotency_key VARCHAR(100) NOT NULL,
    user_id BIGINT NOT NULL,
    community_id BIGINT NOT NULL,
    endpoint VARCHAR(120) NOT NULL,
    response_status INT NOT NULL,
    response_body TEXT NOT NULL,
    expires_at DATETIME(3) NOT NULL,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT uk_idempotency_user_endpoint UNIQUE (idempotency_key, user_id, endpoint),
    CONSTRAINT fk_idempotency_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_idempotency_community FOREIGN KEY (community_id) REFERENCES communities (id)
);

CREATE INDEX idx_idempotency_expires ON idempotency_keys (expires_at);
