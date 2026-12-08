-- 002_baseline_columns.sql
-- Store initial shelter occupancy and incident count on baseline intervention snapshots

ALTER TABLE intervention_snapshots ADD COLUMN shelter_occupancy_pct REAL NOT NULL DEFAULT 0;
ALTER TABLE intervention_snapshots ADD COLUMN initial_incidents_count INTEGER NOT NULL DEFAULT 0;
