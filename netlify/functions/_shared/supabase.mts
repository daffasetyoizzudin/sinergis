export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function getSupabaseEnv(): SupabaseEnv {
  const url = String(Netlify.env.get('VITE_SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const anonKey = String(Netlify.env.get('VITE_SUPABASE_ANON_KEY') || '').trim();
  if (!url || !anonKey) {
    throw new Error('Konfigurasi Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) belum tersedia.');
  }
  return { url, anonKey };
}

export function supabaseHeaders(anonKey: string, bearer?: string): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${bearer || anonKey}`,
    Accept: 'application/json',
  };
}

export async function fetchSupabaseJson<T>(url: string, anonKey: string, bearer?: string): Promise<T> {
  const res = await fetch(url, { headers: supabaseHeaders(anonKey, bearer) });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export async function fetchSupabasePaged<T>(
  baseUrl: string,
  anonKey: string,
  pageSize = 1000
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1;
    const res = await fetch(baseUrl, {
      headers: {
        ...supabaseHeaders(anonKey),
        Range: `${from}-${to}`,
        'Range-Unit': 'items',
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 200)}`);
    }
    const page = (await res.json()) as T[];
    if (Array.isArray(page)) rows.push(...page);
    if (!Array.isArray(page) || page.length < pageSize) break;
  }
  return rows;
}
