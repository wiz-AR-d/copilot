-- 1. Create the enum for routing behaviors
CREATE TYPE routing_behavior AS ENUM ('ai', 'guideline', 'exact_output', 'exact_output_plus_ai');

-- 2. Create the root Playbooks table
CREATE TABLE playbooks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    guidelines TEXT, -- Global Persona Prompt
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Create the Checklists table (Chronological steps for the UI HUD)
CREATE TABLE playbook_checklists (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    playbook_id UUID REFERENCES playbooks(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    title TEXT NOT NULL, -- e.g., "Discovery"
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Create the Category Behaviors table (Broad intent overrides)
CREATE TABLE category_behaviors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    playbook_id UUID REFERENCES playbooks(id) ON DELETE CASCADE,
    category_code TEXT NOT NULL, -- e.g., "BUDGET", "TECHNICAL_ISSUE"
    behavior routing_behavior NOT NULL DEFAULT 'ai',
    guideline_text TEXT, -- Nullable, used for guideline or exact_output
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(playbook_id, category_code) -- A playbook can only have one behavior per category
);

-- 5. Create the Keyword Bypasses table (Specific trigger words)
CREATE TABLE keyword_bypasses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    playbook_id UUID REFERENCES playbooks(id) ON DELETE CASCADE,
    keyword TEXT NOT NULL, -- e.g., "HubSpot", "100% guarantee"
    behavior routing_behavior NOT NULL DEFAULT 'ai',
    guideline_text TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Add Row Level Security (RLS) Policies
-- (For this phase, we allow authenticated users to read. You can restrict this later based on org_id)

ALTER TABLE playbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE playbook_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE category_behaviors ENABLE ROW LEVEL SECURITY;
ALTER TABLE keyword_bypasses ENABLE ROW LEVEL SECURITY;

-- Drop restrictive SELECT-only policies if they exist
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON playbooks;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON playbook_checklists;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON category_behaviors;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON keyword_bypasses;

-- Allow full CRUD access (SELECT, INSERT, UPDATE, DELETE) for anon & authenticated
CREATE POLICY "Allow full access on playbooks" ON playbooks FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow full access on playbook_checklists" ON playbook_checklists FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow full access on category_behaviors" ON category_behaviors FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow full access on keyword_bypasses" ON keyword_bypasses FOR ALL USING (true) WITH CHECK (true);

-- Insert Dummy Data to replicate our local JSON files
INSERT INTO playbooks (id, name, guidelines) 
VALUES ('11111111-1111-1111-1111-111111111111', 'saas', 'You are an elite B2B SaaS sales coach...');

INSERT INTO category_behaviors (playbook_id, category_code, behavior, guideline_text)
VALUES ('11111111-1111-1111-1111-111111111111', 'BUY_SIGNAL', 'guideline', 'Instruct the Rep to suggest setting up a 15-minute trial onboarding sandbox next Tuesday.');

INSERT INTO keyword_bypasses (playbook_id, keyword, behavior, guideline_text)
VALUES 
('11111111-1111-1111-1111-111111111111', 'demo session', 'guideline', 'Instruct the Rep to offer a free 14-day Sandbox trial account.'),
('11111111-1111-1111-1111-111111111111', '100% guarantee', 'exact_output', 'WARNING: Never guarantee a job or outcome.'),
('11111111-1111-1111-1111-111111111111', 'hubspot', 'ai', null),
('11111111-1111-1111-1111-111111111111', 'architecture diagram', 'exact_output_plus_ai', 'Displaying Architecture Diagram (https://example.com/diagram.png)');

-- Run this to update the category_behaviors table with the missing columns
ALTER TABLE category_behaviors
ADD COLUMN label TEXT,
ADD COLUMN description TEXT;

-- Update the dummy record
UPDATE category_behaviors 
SET label = 'Buying Signal / Next Steps',
    description = 'Asks for next steps, scheduling, booking a session, taking a free aptitude/scholarship test, or explicitly agreeing to a Rep''s direct next-step proposal.'
WHERE category_code = 'BUY_SIGNAL';
