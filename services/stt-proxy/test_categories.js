import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://dyftqmckalsdfqhckual.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_yTntMzKimTyBxhqIL2iHJg_ECzr-GNC';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function test() {
  const pbId = 'bfe835d8-8427-444f-96de-4332cc03d22b'; // Newton School
  console.log("Attempting insert with only core columns...");
  const insertRes = await supabase.from('category_behaviors').insert({
    playbook_id: pbId,
    category_code: 'TEST_CAT',
    behavior: 'guideline',
    guideline_text: 'Test coaching guideline'
  }).select();
  console.log("Insert result:", insertRes);
}

test().catch(console.error);
