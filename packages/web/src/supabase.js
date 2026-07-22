import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = 'https://dyftqmckalsdfqhckual.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_yTntMzKimTyBxhqIL2iHJg_ECzr-GNC';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true // We set this to true for the web dashboard to allow magic links if needed
  }
});
