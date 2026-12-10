import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

// فقط کلید anon در مرورگر قرار می‌گیرد. هرگز service_role را اینجا نگذارید.
export const supabase = url && anon ? createClient(url, anon) : null;