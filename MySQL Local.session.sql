CREATE TABLE IF NOT EXISTS tickets (
    ticket_id VARCHAR(255) PRIMARY KEY,
    description TEXT,
    device_info TEXT,
    category VARCHAR(100),
    status ENUM('open', 'in_progress', 'resolved', 'closed') DEFAULT 'open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT '1970-01-01 00:00:01', -- just a placeholder
    INDEX idx_status (status),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB;