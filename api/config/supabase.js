import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config()

const supabaseUrl = process.env.SUPABASE_URL
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY

if (!supabaseUrl || !supabaseServiceKey) {
  console.warn("⚠️ Supabase URL yoki Service Key (.env) da ko'rsatilmagan. Rasmlar yuklanishida xatolik chiqishi mumkin.")
}

const isPlaceholder = !supabaseUrl || supabaseUrl === 'YOUR_SUPABASE_PROJECT_URL';

// Bypasses Row Level Security to upload files via the backend properly
export const supabase = createClient(
  isPlaceholder ? 'https://placeholder.supabase.co' : supabaseUrl, 
  supabaseServiceKey || 'placeholder', 
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
)
