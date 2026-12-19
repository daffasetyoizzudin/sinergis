import type { Config } from '@netlify/functions';
import { fetchSupabaseJson, getSupabaseEnv } from './_shared/supabase.mts';

export default async () => {
  try {
    const { url, anonKey } = getSupabaseEnv();
    const [categories, clusters, collections] = await Promise.all([
      fetchSupabaseJson<unknown[]>(`${url}/rest/v1/categories?select=id,position,data&order=position.asc`, anonKey),
      fetchSupabaseJson<unknown[]>(`${url}/rest/v1/clusters?select=id,position,data&order=position.asc`, anonKey),
      fetchSupabaseJson<unknown[]>(`${url}/rest/v1/app_collections?select=key,value`, anonKey),
    ]);

    return new Response(
      JSON.stringify({
        synced_at: new Date().toISOString(),
        categories,
        clusters,
        collections,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
          'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=86400, stale-while-revalidate=604800',
          'Netlify-Cache-Tag': 'sinergi-public,sinergi-ref',
          'Netlify-Vary': 'query=v',
        },
      }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Gagal memuat data referensi publik.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
};

export const config: Config = {
  path: '/api/public-ref',
  method: ['GET'],
};
