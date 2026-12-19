const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;

export const env = {
  /** Printed inside every QR code. Falls back to the Vercel production domain automatically. */
  appUrl: process.env.NEXT_PUBLIC_APP_URL || (vercelUrl ? `https://${vercelUrl}` : 'http://localhost:3000'),
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
};
/** True when real Supabase credentials are present. Pages show a setup notice otherwise. */
export const isSupabaseConfigured = () =>
  !!env.supabaseUrl && !!env.supabaseAnonKey && !env.supabaseUrl.includes('YOUR-PROJECT');
