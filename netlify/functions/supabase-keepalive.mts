import type { Config } from '@netlify/functions';
import { getSupabaseEnv, supabaseHeaders } from './_shared/supabase.mts';

/**
 * Keep-alive ringan setiap 3 hari (03:00 WIB = 20:00 UTC) untuk mencegah
 * Supabase Free Tier auto-pause karena tidak aktif selama 7 hari.
 */
export default async () => {
  try {
    const { url, anonKey } = getSupabaseEnv();
    const res = await fetch(`${url}/rest/v1/rpc/get_sync_meta`, {
      method: 'POST',
      headers: {
        ...supabaseHeaders(anonKey),
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    console.log('Supabase keep-alive status:', res.status);
  } catch (err) {
    console.error('Supabase keep-alive error:', err);
  }
};

export const config: Config = {
  schedule: '0 20 */3 * *', // 03:00 WIB (UTC+7) setiap 3 hari
};
