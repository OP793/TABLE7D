const env = import.meta.env

export const SUPABASE_URL = env.VITE_SUPABASE_URL?.trim() ?? ''
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

/**
 * Mocks are on when VITE_USE_MOCKS=true, or when it is unset and no Supabase
 * URL is configured (so a fresh clone runs without keys).
 */
export const USE_MOCKS =
  env.VITE_USE_MOCKS === 'true' || (env.VITE_USE_MOCKS !== 'false' && !SUPABASE_URL)

export const CONFIG_ERROR =
  !USE_MOCKS && (!SUPABASE_URL || !SUPABASE_ANON_KEY)
    ? 'The app is missing its Supabase settings (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).'
    : null
