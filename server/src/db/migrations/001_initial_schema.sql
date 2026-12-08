-- 001_initial_schema.sql
-- ReliefMesh AI core relational schema (SQLite WAL + Foreign Keys)

CREATE TABLE IF NOT EXISTS simulations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scenario_type TEXT NOT NULL CHECK (scenario_type IN ('coastal_cyclone', 'urban_earthquake', 'flash_flood_valley')),
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'paused')),
  tick_count INTEGER NOT NULL DEFAULT 0 CHECK (tick_count >= 0),
  speed_multiplier INTEGER NOT NULL DEFAULT 1 CHECK (speed_multiplier IN (1, 2, 5)),
  baseline_captured_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sectors (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  grid_x INTEGER NOT NULL,
  grid_y INTEGER NOT NULL,
  population_est INTEGER NOT NULL CHECK (population_est >= 0),
  vulnerable_pop_est INTEGER NOT NULL CHECK (vulnerable_pop_est >= 0),
  hazard_level TEXT NOT NULL DEFAULT 'moderate' CHECK (hazard_level IN ('low', 'moderate', 'high', 'severe')),
  power_status TEXT NOT NULL DEFAULT 'online' CHECK (power_status IN ('online', 'degraded', 'outage')),
  comms_status TEXT NOT NULL DEFAULT 'online' CHECK (comms_status IN ('online', 'degraded', 'offline')),
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  UNIQUE (simulation_id, code)
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  sector_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('medical', 'rescue', 'fire', 'flood', 'utility', 'supply')),
  severity TEXT NOT NULL CHECK (severity IN ('P1', 'P2', 'P3', 'P4')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'triaged', 'proposed', 'dispatched', 'in_progress', 'resolved')),
  people_affected INTEGER NOT NULL DEFAULT 1 CHECK (people_affected >= 0),
  vulnerable_affected INTEGER NOT NULL DEFAULT 0 CHECK (vulnerable_affected >= 0),
  casualties_est INTEGER NOT NULL DEFAULT 0 CHECK (casualties_est >= 0),
  priority_score REAL NOT NULL DEFAULT 0,
  priority_breakdown_json TEXT,
  pos_x REAL NOT NULL,
  pos_y REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS road_segments (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  from_sector_id TEXT NOT NULL,
  to_sector_id TEXT NOT NULL,
  name TEXT NOT NULL,
  condition TEXT NOT NULL DEFAULT 'clear' CHECK (condition IN ('clear', 'congested', 'flooded', 'blocked')),
  base_time_min REAL NOT NULL CHECK (base_time_min > 0),
  flood_severity REAL NOT NULL DEFAULT 0 CHECK (flood_severity >= 0 AND flood_severity <= 1),
  env_risk REAL NOT NULL DEFAULT 0 CHECK (env_risk >= 0 AND env_risk <= 1),
  blockage_reason TEXT,
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (from_sector_id) REFERENCES sectors(id) ON DELETE CASCADE,
  FOREIGN KEY (to_sector_id) REFERENCES sectors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vehicles (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  callsign TEXT NOT NULL,
  unit_type TEXT NOT NULL CHECK (unit_type IN ('ambulance', 'rescue_truck', 'fire_engine', 'supply_van', 'boat', 'drone')),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'reserved', 'en_route', 'on_scene', 'returning', 'maintenance')),
  current_sector_id TEXT NOT NULL,
  pos_x REAL NOT NULL,
  pos_y REAL NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 1 CHECK (capacity > 0),
  fuel_pct REAL NOT NULL DEFAULT 100 CHECK (fuel_pct >= 0 AND fuel_pct <= 100),
  assigned_incident_id TEXT,
  route_json TEXT,
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (current_sector_id) REFERENCES sectors(id) ON DELETE RESTRICT,
  FOREIGN KEY (assigned_incident_id) REFERENCES incidents(id) ON DELETE SET NULL,
  UNIQUE (simulation_id, callsign)
);

CREATE TABLE IF NOT EXISTS shelters (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  sector_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'near_capacity', 'full', 'offline')),
  capacity_total INTEGER NOT NULL CHECK (capacity_total > 0),
  occupancy_current INTEGER NOT NULL DEFAULT 0 CHECK (occupancy_current >= 0),
  medical_beds_total INTEGER NOT NULL DEFAULT 0 CHECK (medical_beds_total >= 0),
  medical_beds_used INTEGER NOT NULL DEFAULT 0 CHECK (medical_beds_used >= 0),
  water_pct REAL NOT NULL DEFAULT 100 CHECK (water_pct >= 0 AND water_pct <= 100),
  power_pct REAL NOT NULL DEFAULT 100 CHECK (power_pct >= 0 AND power_pct <= 100),
  pos_x REAL NOT NULL,
  pos_y REAL NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS supply_depots (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  sector_id TEXT NOT NULL,
  name TEXT NOT NULL,
  food_units INTEGER NOT NULL DEFAULT 0 CHECK (food_units >= 0),
  water_units INTEGER NOT NULL DEFAULT 0 CHECK (water_units >= 0),
  medical_kits INTEGER NOT NULL DEFAULT 0 CHECK (medical_kits >= 0),
  generator_units INTEGER NOT NULL DEFAULT 0 CHECK (generator_units >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS weather_snapshots (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  sector_id TEXT NOT NULL,
  condition TEXT NOT NULL,
  wind_kph REAL NOT NULL DEFAULT 0,
  rainfall_mm_hr REAL NOT NULL DEFAULT 0,
  flood_depth_m REAL NOT NULL DEFAULT 0,
  visibility_km REAL NOT NULL DEFAULT 10,
  severity_index REAL NOT NULL DEFAULT 0 CHECK (severity_index >= 0 AND severity_index <= 1),
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (sector_id) REFERENCES sectors(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dispatch_proposals (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  incident_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  shelter_id TEXT,
  supply_allocation_json TEXT,
  selected_route_json TEXT NOT NULL,
  alternative_route_json TEXT,
  eta_min REAL NOT NULL CHECK (eta_min >= 0),
  route_risk_score REAL NOT NULL CHECK (route_risk_score >= 0),
  safety_explanation TEXT NOT NULL,
  priority_score REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval', 'approved', 'rejected', 'superseded', 'expired')),
  rejection_reason TEXT,
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
  FOREIGN KEY (shelter_id) REFERENCES shelters(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS dispatches (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  proposal_id TEXT,
  incident_id TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  shelter_id TEXT,
  route_json TEXT NOT NULL,
  eta_min REAL NOT NULL CHECK (eta_min >= 0),
  route_risk_score REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'en_route' CHECK (status IN ('en_route', 'arrived', 'completed', 'cancelled')),
  approved_by TEXT NOT NULL DEFAULT 'human_dispatcher',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE,
  FOREIGN KEY (proposal_id) REFERENCES dispatch_proposals(id) ON DELETE SET NULL,
  FOREIGN KEY (incident_id) REFERENCES incidents(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
  FOREIGN KEY (shelter_id) REFERENCES shelters(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS action_plans (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  conflicts_detected_count INTEGER NOT NULL DEFAULT 0,
  conflicts_resolved_json TEXT NOT NULL DEFAULT '[]',
  proposals_created_count INTEGER NOT NULL DEFAULT 0,
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS intervention_snapshots (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  snapshot_type TEXT NOT NULL CHECK (snapshot_type IN ('before_baseline', 'after_current')),
  tick_count INTEGER NOT NULL DEFAULT 0,
  avg_eta_min REAL NOT NULL DEFAULT 0,
  on_time_pct REAL NOT NULL DEFAULT 0,
  supply_utilization_pct REAL NOT NULL DEFAULT 0,
  supplies_delivered INTEGER NOT NULL DEFAULT 0,
  incident_coverage_pct REAL NOT NULL DEFAULT 0,
  vulnerable_reached_pct REAL NOT NULL DEFAULT 0,
  avg_route_risk REAL NOT NULL DEFAULT 0,
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_decisions (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL,
  agent_name TEXT NOT NULL CHECK (agent_name IN ('PriorityAgent', 'HazardAgent', 'RoutingAgent', 'DispatchAgent', 'ShelterAgent', 'CoordinationAgent')),
  stage_order INTEGER NOT NULL CHECK (stage_order BETWEEN 1 AND 6),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  decision_summary TEXT NOT NULL,
  rationale TEXT NOT NULL,
  confidence REAL NOT NULL DEFAULT 0.9 CHECK (confidence >= 0 AND confidence <= 1),
  inputs_json TEXT NOT NULL DEFAULT '{}',
  outputs_json TEXT NOT NULL DEFAULT '{}',
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS event_logs (
  id TEXT PRIMARY KEY,
  simulation_id TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('info', 'warn', 'critical')),
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  is_simulated INTEGER NOT NULL DEFAULT 1 CHECK (is_simulated IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (simulation_id) REFERENCES simulations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_incidents_sim_status ON incidents(simulation_id, status);
CREATE INDEX IF NOT EXISTS idx_roads_sim ON road_segments(simulation_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_sim_status ON vehicles(simulation_id, status);
CREATE INDEX IF NOT EXISTS idx_proposals_sim_status ON dispatch_proposals(simulation_id, status);
CREATE INDEX IF NOT EXISTS idx_decisions_sim_cycle ON agent_decisions(simulation_id, cycle_id);
CREATE INDEX IF NOT EXISTS idx_events_sim_created ON event_logs(simulation_id, created_at);
