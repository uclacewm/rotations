import type { Page, Route } from '@playwright/test';

export interface MockState {
  overrides: { key: string; avail: boolean; pref: boolean; updated_by: string | null; updated_at: number }[];
  notes: { id: number; name: string; note: string; submitted_at: number }[];
  confirmations: { name: string; confirmed_at: number }[];
  customProviders: { name: string; cred: string; tier: string; locs: string[] }[];
  /** Other rot_docs rows by collection → id → data. Made-up people only. */
  rotDocs: Record<string, Record<string, unknown>>;
  coordinator: boolean;
  password: string;
  writes: { table: string; method: string; body: unknown }[];
}

export function defaultState(): MockState {
  return {
    overrides: [{ key: 'Alan Chu||Santa Monica|mon|pm', avail: false, pref: false, updated_by: 'Alan Chu', updated_at: Date.now() - 3_600_000 }],
    notes: [{ id: 1, name: 'Mary Fok', note: 'Out the week of 12/21', submitted_at: Date.now() - 86_400_000 }],
    confirmations: [{ name: 'Mary Fok', confirmed_at: Date.now() - 2 * 86_400_000 }],
    customProviders: [{ name: 'Nova Newdoc', cred: 'DO', tier: 'md', locs: ['Torrance'] }],
    rotDocs: {
      private: { seed: { seed_rotators: [
        { id: 101, name: 'Ada Example', type: 'ms4', start: '2099-03-02', end: '2099-03-20' },
        { id: 102, name: 'Ben Sample', type: 'resident', email: 'ben@example.org', start: '2099-04-06', end: '2099-04-17', degree: 'MD', affil: 'UCLA', specialty: 'Internal Medicine', trainingYear: 'PGY-2' },
        { id: 103, name: 'Cy Test', type: 'fellow', email: 'cy@example.org', dateSessions: [{ date: '2099-05-07', session: 'pm' }, { date: '2099-05-14', session: 'am' }], start: '2099-05-07', end: '2099-05-14' },
      ] } },
      approved_schedules: {
        '103-2099-05-07': { key: '103-2099-05-07', rotatorId: 103, rotatorName: 'Cy Test', startDate: '2099-05-07', approved: true,
          resGrid: [{ date: '2099-05-07', dayType: 'clinical', am: '__out__', pm: 'Mary Fok' }, { date: '2099-05-14', dayType: 'clinical', am: 'Katie Hu' }] },
      },
    },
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
      // Far-future expiry so tests that fake the browser clock (page.clock) still have a valid session.
      const expiresAt = 4_200_000_000;
      return json(route, {
        access_token: 'test-token', token_type: 'bearer', expires_in: expiresAt - Math.floor(Date.now() / 1000), expires_at: expiresAt, refresh_token: 'r',
        user: { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: body.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      });
    }
    if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204 });
    if (url.pathname.endsWith('/user') && route.request().method() === 'PUT') {
      const { password } = route.request().postDataJSON() as { password: string };
      if (password === state.password) return json(route, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }, 422);
      state.password = password;
    }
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
    if (table === 'rot_preceptor_confirmations') {
      if (method === 'POST') {
        const rows = ([] as MockState['confirmations']).concat(req.postDataJSON());
        rows.forEach(r => { state.confirmations = state.confirmations.filter(c => c.name !== r.name).concat(r); });
        return route.fulfill({ status: 201, body: '' });
      }
      return json(route, state.confirmations);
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
      if (method === 'POST') {
        const rows = ([] as { collection: string; id: string; data: unknown }[]).concat(req.postDataJSON());
        rows.forEach(r => { (state.rotDocs[r.collection] ??= {})[r.id] = r.data; });
        return route.fulfill({ status: 201, body: '' });
      }
      if (method === 'DELETE') {
        const docs = state.rotDocs[(coll ?? '').replace(/^eq\./, '')];
        if (docs && id) delete docs[id.replace(/^eq\./, '')];
        return route.fulfill({ status: 204, body: '' });
      }
      if (method !== 'GET') return route.fulfill({ status: 204, body: '' });
      const docs = state.rotDocs[(coll ?? '').replace(/^eq\./, '')] ?? {};
      const rows = Object.entries(docs)
        .filter(([k]) => !id || `eq.${k}` === id)
        .map(([k, data]) => ({ id: k, data }));
      return single ? json(route, rows[0] ?? null) : json(route, rows);
    }
    return json(route, []);
  });
  return state;
}
