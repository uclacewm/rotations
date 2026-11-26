import type { Page, Route } from '@playwright/test';

export interface MockState {
  overrides: { key: string; avail: boolean; pref: boolean; updated_by: string | null; updated_at: number }[];
  notes: { id: number; name: string; note: string; submitted_at: number }[];
  customProviders: { name: string; cred: string; tier: string; locs: string[] }[];
  coordinator: boolean;
  password: string;
  writes: { table: string; method: string; body: unknown }[];
}

export function defaultState(): MockState {
  return {
    overrides: [{ key: 'Alan Chu||Santa Monica|mon|pm', avail: false, pref: false, updated_by: 'Alan Chu', updated_at: Date.now() - 3_600_000 }],
    notes: [{ id: 1, name: 'Mary Fok', note: 'Out the week of 12/21', submitted_at: Date.now() - 86_400_000 }],
    customProviders: [{ name: 'Nova Newdoc', cred: 'DO', tier: 'md', locs: ['Torrance'] }],
    coordinator: true,
    password: 'correct-horse',
    writes: [],
  };
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Intercepts every Supabase call (REST, RPC, Auth, Realtime) for the page. */
export async function mockSupabase(page: Page, state: MockState = defaultState()) {
  await page.route(/supabase\.co\/realtime\//, r => r.abort());
  await page.route(/supabase\.co\/auth\/v1\//, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/token')) {
      const body = route.request().postDataJSON() as { email?: string; password?: string };
      if (body.password !== state.password) return json(route, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' }, 400);
      const now = Math.floor(Date.now() / 1000);
      return json(route, {
        access_token: 'test-token', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r',
        user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: body.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      });
    }
    if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204 });
    if (url.pathname.endsWith('/user')) return json(route, { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'coord@example.edu' });
    return json(route, {});
  });
  await page.route(/supabase\.co\/rest\/v1\//, async route => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split('/rest/v1/')[1];
    const method = req.method();
    if (method !== 'GET' && method !== 'HEAD') {
      let body: unknown = null;
      try { body = req.postDataJSON(); } catch { /* no body */ }
      state.writes.push({ table, method, body });
    }
    if (table === 'rpc/rot_is_coordinator') return json(route, state.coordinator);
    if (table === 'overrides') {
      if (method === 'POST') {
        const rows = ([] as MockState['overrides']).concat(req.postDataJSON());
        rows.forEach(r => { state.overrides = state.overrides.filter(o => o.key !== r.key).concat(r); });
        return route.fulfill({ status: 201, body: '' });
      }
      return json(route, [...state.overrides].sort((a, b) => b.updated_at - a.updated_at));
    }
    if (table === 'notes') {
      if (method === 'POST') { state.notes.unshift(req.postDataJSON()); return route.fulfill({ status: 201, body: '' }); }
      if (method === 'DELETE') return route.fulfill({ status: 204, body: '' });
      return json(route, state.notes);
    }
    if (table === 'rot_docs') {
      const coll = url.searchParams.get('collection');
      const id = url.searchParams.get('id');
      const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object');
      if (coll === 'eq.kv' && id === 'eq.ewm_custom_providers') {
        const row = { data: { value: state.customProviders } };
        return json(route, single ? row : [row]);
      }
      if (method !== 'GET') return route.fulfill({ status: 201, body: '' });
      return single ? json(route, null) : json(route, []);
    }
    return json(route, []);
  });
  return state;
}
