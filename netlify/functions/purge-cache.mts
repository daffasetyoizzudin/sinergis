import type { Config } from '@netlify/functions';
import { purgeCache } from '@netlify/cache';
import { getSupabaseEnv, supabaseHeaders } from './_shared/supabase.mts';

const ALLOWED_TAGS = new Set(['sinergi-ref', 'sinergi-dynamic', 'sinergi-public']);

export default async (req: Request) => {
  try {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return Response.json({ error: 'Token autentikasi diperlukan.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }

    const { url, anonKey } = getSupabaseEnv();

    // Verifikasi JWT pengguna lewat Supabase Auth API
    const userRes = await fetch(`${url}/auth/v1/user`, {
      headers: supabaseHeaders(anonKey, token),
    });
    if (!userRes.ok) {
      return Response.json({ error: 'Sesi tidak valid.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    const user = (await userRes.json()) as { id?: string };
    if (!user?.id) {
      return Response.json({ error: 'Pengguna tidak dikenali.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }

    // Pastikan peran pengguna aktif adalah admin dan tidak diblokir
    const profRes = await fetch(
      `${url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role,is_blocked`,
      { headers: supabaseHeaders(anonKey, token) }
    );
    if (!profRes.ok) {
      return Response.json({ error: 'Gagal memverifikasi peran Admin.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }
    const profiles = (await profRes.json()) as Array<{ role?: string; is_blocked?: boolean }>;
    const profile = profiles?.[0];
    if (!profile || profile.role !== 'admin' || profile.is_blocked) {
      return Response.json({ error: 'Akses ditolak: khusus Admin.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
    }

    let body: { tags?: unknown } = {};
    try {
      body = (await req.json()) as { tags?: unknown };
    } catch {
      body = {};
    }

    const requested = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim()).filter((t) => ALLOWED_TAGS.has(t))
      : [];
    const tags = requested.length ? requested : ['sinergi-ref', 'sinergi-dynamic'];

    try {
      await purgeCache({ tags });
    } catch (purgeErr) {
      console.warn('purgeCache notice:', purgeErr);
    }

    return Response.json(
      { ok: true, purged: tags, at: new Date().toISOString() },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Gagal membersihkan cache CDN.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
};

export const config: Config = {
  path: '/api/purge-cache',
  method: ['POST'],
};
