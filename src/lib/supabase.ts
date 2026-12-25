import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.local. Restart npm run dev after editing .env.local.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);

export type Service = {
  id: string;
  name: string;
  duration_min: number;
  price_usd: number;
  active: boolean;
};

export type Booking = {
  id: string;
  service_id: string;
  client_name: string;
  client_contact: string;
  notes: string | null;
  start_time: string;
  end_time: string;
  status: 'confirmed' | 'completed' | 'canceled' | 'blocked';
};
