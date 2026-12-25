CREATE TABLE users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(20) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT uk_users_email UNIQUE (email),
    CONSTRAINT chk_users_role CHECK (role IN ('ADMIN', 'RESIDENT', 'GUARD', 'STAFF', 'COMMITTEE'))
);

CREATE TABLE flats (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tower_code VARCHAR(20) NOT NULL,
    flat_number VARCHAR(20) NOT NULL,
    floor_number INT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OCCUPIED',
    created_at DATETIME(3) NOT NULL,
    CONSTRAINT uk_flats_tower_number UNIQUE (tower_code, flat_number)
);

CREATE TABLE user_flats (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    flat_id BIGINT NOT NULL,
    occupancy_type VARCHAR(20) NOT NULL,
    primary_flat BOOLEAN NOT NULL DEFAULT TRUE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT uk_user_flats_user_flat UNIQUE (user_id, flat_id),
    CONSTRAINT fk_user_flats_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_user_flats_flat FOREIGN KEY (flat_id) REFERENCES flats (id),
    CONSTRAINT chk_user_flats_occupancy CHECK (occupancy_type IN ('OWNER', 'TENANT'))
);

CREATE INDEX idx_user_flats_user_active ON user_flats (user_id, active);

CREATE TABLE complaints (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    flat_id BIGINT NOT NULL,
    created_by_user_id BIGINT NOT NULL,
    title VARCHAR(120) NOT NULL,
    description TEXT,
    location_zone VARCHAR(60) NOT NULL,
    category VARCHAR(30) NOT NULL DEFAULT 'UNCATEGORISED',
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    resolution_notes TEXT,
    version INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL,
    updated_at DATETIME(3) NOT NULL,
    CONSTRAINT fk_complaints_flat FOREIGN KEY (flat_id) REFERENCES flats (id),
    CONSTRAINT fk_complaints_creator FOREIGN KEY (created_by_user_id) REFERENCES users (id)
);

CREATE INDEX idx_complaints_flat_created ON complaints (flat_id, created_at);
CREATE INDEX idx_complaints_status_category ON complaints (status, category);
