// ============================================================
//  Planner bootstrap
//  1. Coordinator signs in (Supabase Auth)
//  2. Shared + private data are loaded from Supabase
//  3. The planner's storage calls are bridged to Supabase:
//       - claude.use('db') collections  → table rot_docs
//       - localStorage 'ewm_grid_overrides' → table overrides (shared with index.html)
//       - localStorage 'ewm_faculty_leave', 'ewm_eval_sent' → rot_docs/kv (coordinators)
//       - localStorage 'ewm_custom_providers' → rot_docs/kv (public, so index.html lists them)
//  4. js/planner-app.js is loaded
// ============================================================
/* global sb, RotData, COORD_EMAIL */
(function () {
  const PRIVATE_KV = ['ewm_faculty_leave', 'ewm_eval_sent'];
  const PUBLIC_KV = ['ewm_custom_providers'];
  const GRID_KEY = 'ewm_grid_overrides';
  // ?embed=1: shown inside the React planner (which provides nav, top bar and sign-in)
  const EMBED = new URLSearchParams(location.search).get('embed') === '1';
  const rawSetItem = Storage.prototype.setItem; // writes that must not be synced back
  let gridSnapshot = {};
  let who = 'Coordinator';

  // ---------- sign-in overlay ----------
  function showGate(msg) {
    let gate = document.getElementById('rot-gate');
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'rot-gate';
      gate.innerHTML = `
        <form class="rot-gate-card" autocomplete="on">
          <div class="rot-gate-brand">Rotation Planner</div>
          <div class="rot-gate-sub">Center for East-West Medicine · coordinator sign-in</div>
          <label for="rot-gate-email">Email</label>
          <input id="rot-gate-email" type="email" autocomplete="username" required>
          <label for="rot-gate-pw">Password</label>
          <input id="rot-gate-pw" type="password" autocomplete="current-password" required>
          <div id="rot-gate-msg" class="rot-gate-msg"></div>
          <button type="submit" class="btn btn-primary" id="rot-gate-btn">Sign in</button>
          <a class="rot-gate-link" href="../#/">← Preceptor availability page</a>
        </form>`;
      document.body.appendChild(gate);
      gate.querySelector('#rot-gate-email').value = COORD_EMAIL || '';
      gate.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = gate.querySelector('#rot-gate-btn');
        btn.disabled = true; btn.textContent = 'Signing in…';
        const { error } = await sb.auth.signInWithPassword({
          email: gate.querySelector('#rot-gate-email').value.trim(),
          password: gate.querySelector('#rot-gate-pw').value
        });
        btn.disabled = false; btn.textContent = 'Sign in';
        if (error) { setGateMsg('Sign-in failed: ' + error.message); return; }
        start();
      });
    }
    gate.style.display = 'flex';
    setGateMsg(msg || '');
    setTimeout(() => gate.querySelector('#rot-gate-pw').focus(), 50);
  }
  function setGateMsg(m) { const el = document.getElementById('rot-gate-msg'); if (el) el.textContent = m; }
  function hideGate() { const g = document.getElementById('rot-gate'); if (g) g.style.display = 'none'; }

  // ---------- claude.use('db') replacement backed by rot_docs ----------
  function makeSnap(rows) {
    return {
      docs: rows.map(r => ({ id: r.id, exists: true, data: () => r.data })),
      get size() { return rows.length; },
      get empty() { return rows.length === 0; }
    };
  }
  const listeners = {}; // collection → [cb]
  async function refresh(collection) {
    const rows = await RotData.listDocs(collection);
    (listeners[collection] || []).forEach(cb => { try { cb(makeSnap(rows)); } catch (e) { console.error(e); } });
  }
  const db = {
    collection(name) {
      return {
        doc(id) {
          id = String(id);
          return {
            async set(data) { await RotData.setDoc(name, id, data); refresh(name); },
            async update(fields) {
              const cur = (await RotData.getDoc(name, id)) || {};
              await RotData.setDoc(name, id, Object.assign({}, cur, fields)); refresh(name);
            },
            async delete() { await RotData.deleteDoc(name, id); refresh(name); },
            async get() {
              const d = await RotData.getDoc(name, id);
              return { id, exists: d !== null, data: () => d };
            }
          };
        },
        async get() { return makeSnap(await RotData.listDocs(name)); },
        onSnapshot(cb, onErr) {
          (listeners[name] = listeners[name] || []).push(cb);
          refresh(name).catch(e => onErr && onErr(e));
          return () => { listeners[name] = listeners[name].filter(f => f !== cb); };
        }
      };
    }
  };
  function startRealtime() {
    try {
      sb.channel('rot_docs_changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'rot_docs' }, payload => {
          const c = (payload.new && payload.new.collection) || (payload.old && payload.old.collection);
          if (c && listeners[c]) refresh(c).catch(() => {});
          else Object.keys(listeners).forEach(k => refresh(k).catch(() => {}));
        })
        .subscribe();
    } catch (e) { console.warn('Realtime unavailable; using polling', e); }
    // Fallback poll (cheap; a few small collections)
    setInterval(() => Object.keys(listeners).forEach(k => refresh(k).catch(() => {})), 60000);
  }

  // ---------- localStorage bridge ----------
  function installStorageBridge() {
    const rawSet = Storage.prototype.setItem;
    const rawRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key, value) {
      rawSet.call(this, key, value);
      if (this !== window.localStorage) return;
      if (key === GRID_KEY) {
        let next = {};
        try { next = JSON.parse(value || '{}'); } catch (e) { return; }
        const rows = RotData.gridDiffToRows(gridSnapshot, next, who);
        gridSnapshot = next;
        RotData.upsertOverrides(rows).then(() => toast('✓ Availability saved for everyone'))
          .catch(e => { console.error(e); toast('Could not save availability — check connection', true); });
      } else if (PRIVATE_KV.includes(key) || PUBLIC_KV.includes(key)) {
        let data;
        try { data = JSON.parse(value); } catch (e) { data = value; }
        RotData.setDoc('kv', key, { value: data }, PUBLIC_KV.includes(key))
          .catch(e => { console.error(e); toast('Could not save to Supabase', true); });
      }
    };
    Storage.prototype.removeItem = function (key) {
      if (this === window.localStorage && key === GRID_KEY) {
        // "Reset grid" would wipe preceptors' own entries for everyone — not allowed here.
        toast('Reset is turned off: availability is shared with preceptors. Edit cells instead.', true);
        return;
      }
      rawRemove.call(this, key);
    };
    return rawSet;
  }

  function toast(msg, isErr) {
    let t = document.getElementById('rot-toast');
    if (!t) { t = document.createElement('div'); t.id = 'rot-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = 'show' + (isErr ? ' err' : '');
    clearTimeout(t._h); t._h = setTimeout(() => { t.className = ''; }, 2800);
  }

  // The planner registers DOMContentLoaded handlers; it is loaded after that event,
  // so run those handlers right away.
  function patchDomReady() {
    const orig = document.addEventListener.bind(document);
    document.addEventListener = function (type, fn, opts) {
      if (type === 'DOMContentLoaded' && document.readyState !== 'loading') { setTimeout(fn, 0); return; }
      return orig(type, fn, opts);
    };
  }

  function addUserBar(email) {
    const actions = document.querySelector('.topbar-actions');
    if (!actions) return;
    actions.innerHTML = `
      <a class="btn btn-ghost btn-sm" href="../#/" target="_blank" rel="noopener">Preceptor page ↗</a>
      <span style="font-size:12px;color:var(--fg-3);">${email.replace(/</g, '&lt;')}</span>
      <button class="btn btn-ghost btn-sm" id="rot-signout">Sign out</button>`;
    document.getElementById('rot-signout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  }

  // Preceptor notes (submitted on index.html) shown in the Provider Availability panel
  async function addNotesCard() {
    const host = document.querySelector('#panel-providers .panel-right');
    if (!host) return;
    const { data, error } = await sb.from('notes').select('id,name,note,submitted_at').order('submitted_at', { ascending: false }).limit(50);
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-head"><span class="card-head-icon">📝</span><div>
        <div class="card-title">Preceptor Notes</div>
        <div class="card-sub">Submitted on the preceptor availability page</div></div></div>
      <div class="card-body" style="display:flex;flex-direction:column;gap:8px;">${
        error ? '<div style="color:var(--fg-3)">Could not load notes.</div>'
        : !data.length ? '<div style="color:var(--fg-3)">No notes yet.</div>'
        : data.map(n => `<div class="check-item"><div class="check-text"><strong>${esc(n.name)}</strong>
            <span style="color:var(--fg-3);font-size:11px;"> · ${new Date(Number(n.submitted_at)).toLocaleString()}</span>
            <div>${esc(n.note)}</div></div></div>`).join('')}</div>`;
    host.insertBefore(card, host.firstChild);
  }

  async function start() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { showGate(); return; }
    who = session.user.email;
    const { data: isCoord, error: coordErr } = await sb.rpc('rot_is_coordinator');
    if (coordErr || !isCoord) {
      await sb.auth.signOut();
      showGate(coordErr ? 'Supabase setup is incomplete: ' + coordErr.message
                        : 'This account is not on the coordinator list (table rot_coordinators).');
      return;
    }
    hideGate();
    document.getElementById('rot-loading').style.display = 'flex';
    try {
      const [priv, kvRows, ovRows] = await Promise.all([
        RotData.getDoc('private', 'seed'),
        RotData.listDocs('kv'),
        RotData.loadOverrides()
      ]);
      window.ROT_PRIVATE = priv || {};
      const rawSet = installStorageBridge();
      kvRows.forEach(r => {
        if ([...PRIVATE_KV, ...PUBLIC_KV].includes(r.id)) rawSet.call(localStorage, r.id, JSON.stringify(r.data.value));
      });
      gridSnapshot = RotData.toPlannerGrid(ovRows);
      rawSet.call(localStorage, GRID_KEY, JSON.stringify(gridSnapshot));
      const cards = document.getElementById('cherng-cards');
      if (cards) cards.innerHTML = window.ROT_PRIVATE.cherng_cards_html || '';
    } catch (e) {
      console.error(e);
      document.getElementById('rot-loading').textContent = 'Could not load data from Supabase: ' + (e.message || e);
      return;
    }
    window.claude = { use: async (name) => (name === 'db' ? db : null) };
    patchDomReady();
    const s = document.createElement('script');
    s.src = 'js/planner-app.js';
    s.onload = () => {
      document.getElementById('rot-loading').style.display = 'none';
      startRealtime();
      // Called by the React shell after the coordinator edits availability there
      window.rotReloadOverrides = async () => {
        const rows = await RotData.loadOverrides();
        gridSnapshot = RotData.toPlannerGrid(rows);
        rawSetItem.call(localStorage, GRID_KEY, JSON.stringify(gridSnapshot));
        try { renderProviderGrid(); } catch (e) { /* panel not built yet */ }
      };
      if (EMBED) {
        const panel = new URLSearchParams(location.search).get('panel');
        if (panel && typeof window.showPanel === 'function') window.showPanel(panel);
        if (window.parent !== window) window.parent.postMessage('rot-legacy-ready', location.origin);
      } else {
        addUserBar(who);
        addNotesCard().catch(() => {});
      }
    };
    document.body.appendChild(s);
  }

  // styles for the gate / toast / loading layer
  const css = document.createElement('style');
  css.textContent = `
    #rot-gate,#rot-loading{position:fixed;inset:0;z-index:10000;background:var(--bg);display:flex;align-items:center;justify-content:center;padding:16px}
    #rot-loading{display:none;color:var(--fg-2);font-size:14px}
    .rot-gate-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:28px;width:100%;max-width:360px;display:flex;flex-direction:column;gap:8px}
    .rot-gate-brand{font-size:13px;font-weight:600;color:var(--accent);letter-spacing:.04em;text-transform:uppercase}
    .rot-gate-sub{font-size:12px;color:var(--fg-3);margin-bottom:10px}
    .rot-gate-msg{font-size:12px;color:var(--warn);min-height:16px}
    .rot-gate-card .btn{justify-content:center}
    .rot-gate-link{font-size:12px;color:var(--fg-3);text-align:center;margin-top:6px}
    #rot-toast{position:fixed;top:16px;right:16px;z-index:10001;background:var(--accent-dark,#003B5C);color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;opacity:0;transform:translateY(-6px);transition:all .2s;pointer-events:none}
    #rot-toast.show{opacity:1;transform:none}#rot-toast.err{background:#BE123C}
    #btn-reset-grid{display:none!important}
    body.rot-embed .nav, body.rot-embed .topbar { display:none !important; }`;
  document.head.appendChild(css);
  document.addEventListener('DOMContentLoaded', () => {
    if (EMBED) document.body.classList.add('rot-embed');
    const l = document.createElement('div'); l.id = 'rot-loading'; l.textContent = 'Loading rotation data…';
    document.body.appendChild(l);
    start();
  });
})();
