import type { Config } from '@netlify/functions';
import { fetchSupabasePaged, getSupabaseEnv } from './_shared/supabase.mts';

export default async () => {
  try {
    const { url, anonKey } = getSupabaseEnv();
    const [spatial_objects, development_plans, profiles] = await Promise.all([
      fetchSupabasePaged<unknown>(`${url}/rest/v1/spatial_objects?select=id,data&order=created_at.asc`, anonKey),
      fetchSupabasePaged<unknown>(`${url}/rest/v1/development_plans?select=id,data&order=created_at.desc`, anonKey),
      fetchSupabasePaged<unknown>(`${url}/rest/v1/profiles?select=id,name,role,is_blocked,created_at`, anonKey),
    ]);

    return new Response(
      JSON.stringify({
        synced_at: new Date().toISOString(),
        spatial_objects,
        development_plans,
        profiles,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=60',
          'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=300, stale-while-revalidate=3600',
          'Netlify-Cache-Tag': 'sinergi-public,sinergi-dynamic',
          'Netlify-Vary': 'query=v',
        },
      }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Gagal memuat data dinamis publik.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
};

export const config: Config = {
  path: '/api/public-dynamic',
  method: ['GET'],
};
