ALTER TABLE complaints
    ADD COLUMN urgency VARCHAR(10) NOT NULL DEFAULT 'MEDIUM';

ALTER TABLE complaints
    ADD CONSTRAINT chk_complaints_urgency CHECK (urgency IN ('LOW', 'MEDIUM', 'HIGH'));

CREATE INDEX idx_complaints_community_created_at ON complaints (community_id, created_at);
