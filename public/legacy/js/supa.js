// ============================================================
//  Supabase client + small data helpers used by planner.html
//  (index.html keeps its own lightweight REST helpers)
// ============================================================
/* global supabase, SUPABASE_URL, SUPABASE_ANON_KEY, PROVIDERS, overrideKey */
window.sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, storageKey: 'cewm-rotations-auth' }
});

const RotData = {
  // ---------- generic document store (table rot_docs) ----------
  async listDocs(collection) {
    const { data, error } = await sb.from('rot_docs').select('id,data').eq('collection', collection);
    if (error) throw error;
    return data || [];
  },
  async getDoc(collection, id) {
    const { data, error } = await sb.from('rot_docs').select('data').eq('collection', collection).eq('id', id).maybeSingle();
    if (error) throw error;
    return data ? data.data : null;
  },
  async setDoc(collection, id, value, isPublic = false) {
    const { error } = await sb.from('rot_docs').upsert({ collection, id: String(id), data: value, is_public: isPublic });
    if (error) throw error;
  },
  async deleteDoc(collection, id) {
    const { error } = await sb.from('rot_docs').delete().eq('collection', collection).eq('id', String(id));
    if (error) throw error;
  },

  // ---------- provider availability overrides (table overrides) ----------
  // Shared with index.html. Row key: "Name||Location|day|am" → {avail, pref}
  async loadOverrides() {
    const { data, error } = await sb.from('overrides').select('key,avail,pref,updated_by,updated_at');
    if (error) throw error;
    const out = {};
    (data || []).forEach(r => { out[r.key] = r; });
    return out;
  },
  async upsertOverrides(rows) {
    if (!rows.length) return;
    const { error } = await sb.from('overrides').upsert(rows);
    if (error) throw error;
  },

  // Convert Supabase rows → the planner's grid format { "Name|day|Loc": {am,pm,prefAm,prefPm} }
  toPlannerGrid(rows) {
    const grid = {};
    Object.values(rows).forEach(r => {
      const m = /^(.*)\|\|(.*)\|(mon|tue|wed|thu|fri)\|(am|pm)$/.exec(r.key);
      if (!m) return;
      const [, name, loc, day, half] = m;
      const k = `${name}|${day}|${loc}`;
      if (!grid[k]) {
        const base = (PROVIDERS[day] || []).find(p => p.name === name && (p.loc || 'Other') === loc);
        grid[k] = {
          am: base ? !!base.avail.am : false, pm: base ? !!base.avail.pm : false,
          prefAm: base ? !!base.pref.am : false, prefPm: base ? !!base.pref.pm : false
        };
      }
      grid[k][half] = !!r.avail;
      grid[k][half === 'am' ? 'prefAm' : 'prefPm'] = !!r.avail && !!r.pref;
    });
    return grid;
  },

  // Rows to write when the planner grid changes (only keys whose values differ)
  gridDiffToRows(prev, next, who) {
    const rows = [];
    const now = Date.now();
    Object.entries(next).forEach(([k, v]) => {
      const p = prev[k];
      if (p && p.am === v.am && p.pm === v.pm && !!p.prefAm === !!v.prefAm && !!p.prefPm === !!v.prefPm) return;
      let [name, day, loc] = k.split('|');
      if (!loc) {
        const base = (PROVIDERS[day] || []).find(x => x.name === name);
        loc = base ? (base.loc || 'Other') : 'Other';
      }
      rows.push({ key: overrideKey(name, loc, day, 'am'), avail: !!v.am, pref: !!v.am && !!v.prefAm, updated_by: who, updated_at: now });
      rows.push({ key: overrideKey(name, loc, day, 'pm'), avail: !!v.pm, pref: !!v.pm && !!v.prefPm, updated_by: who, updated_at: now });
    });
    return rows;
  }
};
