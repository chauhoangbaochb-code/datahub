-- 1. Create students table
CREATE TABLE IF NOT EXISTS students (
    email TEXT PRIMARY KEY,
    first_name TEXT,
    last_name TEXT,
    enrollments TEXT,
    last_sign_in TEXT,
    date_created TEXT,
    courses JSONB DEFAULT '{}'::jsonb,
    history JSONB DEFAULT '[]'::jsonb,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Create metadata table (using a single row for app metadata)
CREATE TABLE IF NOT EXISTS metadata (
    id TEXT PRIMARY KEY DEFAULT 'app',
    last_updated_by TEXT,
    last_updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    total_students INTEGER DEFAULT 0,
    master_file_name TEXT,
    child_files JSONB DEFAULT '[]'::jsonb
);

-- 3. Create snapshots table
CREATE TABLE IF NOT EXISTS snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    total_students INTEGER,
    master_file_name TEXT,
    child_files JSONB,
    kpis JSONB
);

-- 4. Create team_members table
CREATE TABLE IF NOT EXISTS team_members (
    email TEXT PRIMARY KEY,
    added_by TEXT,
    added_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE metadata ENABLE ROW LEVEL SECURITY;
ALTER TABLE snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;

-- 6. Create policies (allowing authenticated admins)
CREATE POLICY "Allow authenticated read" ON students FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated insert" ON students FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated update" ON students FOR UPDATE USING (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated delete" ON students FOR DELETE USING (auth.role() = 'authenticated');

CREATE POLICY "Allow authenticated read meta" ON metadata FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated write meta" ON metadata FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "Allow authenticated read snapshots" ON snapshots FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated write snapshots" ON snapshots FOR ALL USING (auth.role() = 'authenticated');

CREATE POLICY "Allow authenticated read team" ON team_members FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Allow authenticated write team" ON team_members FOR ALL USING (auth.role() = 'authenticated');
