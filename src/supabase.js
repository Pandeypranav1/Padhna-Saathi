
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
        "Supabase URL or Publishable Key is missing. Please check your .env file."
    );
}

export const supabase = createClient(
    supabaseUrl,
    supabasePublishableKey
);
