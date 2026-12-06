/* Homebase dashboard — a static page that talks straight to Supabase.
   No build step, no modules (so it also works opened directly as a file). */
(() => {
  "use strict";
  const LS_CFG = "hb_config";   // { url, key }
  const LS_SESS = "hb_session"; // { access_token, refresh_token, expires_at, user }

  const $ = (s) => document.querySelector(s);
  const show = (el, on = true) => el.classList.toggle("hidden", !on);
  const showView = (name) =>
    ["connect", "auth", "app"].forEach((v) => show($("#" + v), v === name));

  // ---- config + session --------------------------------------------------
  // Config comes from a committed config.js (window.HB_CONFIG) if it's filled
  // in — so the dashboard just works on any browser with no setup. If that
  // file is absent or still has placeholders, we fall back to the connect form
  // (values then kept in this browser's localStorage).
  const bakedCfg = () => {
    const c = window.HB_CONFIG;
    if (!c) return null;
    const url = (c.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const key = (c.SUPABASE_ANON_KEY || "").trim();
    if (!/^https:\/\/[^/]+\.supabase\.co$/.test(url)) return null;
    if (!key || /^YOUR[-_]/i.test(key)) return null;
    return { url, key };
  };
  const storedCfg = () => { try { return JSON.parse(localStorage.getItem(LS_CFG)); } catch { return null; } };
  const getCfg = () => bakedCfg() || storedCfg();
  const setCfg = (c) => localStorage.setItem(LS_CFG, JSON.stringify(c));
  const getSess = () => { try { return JSON.parse(localStorage.getItem(LS_SESS)); } catch { return null; } };
  const setSess = (s) => localStorage.setItem(LS_SESS, JSON.stringify(s));
  const clearSess = () => localStorage.removeItem(LS_SESS);

  const fromAuth = (j) => ({
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Date.now() + (j.expires_in ?? 3600) * 1000,
    user: j.user ?? null
  });

  // ---- Supabase calls -----------------------------------------------------
  async function tokenReq(body, grant) {
    const cfg = getCfg();
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.key },
      body: JSON.stringify(body)
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error_description || j.msg || `Auth failed (${res.status})`);
    return j;
  }

  async function signIn(email, password) {
    setSess(fromAuth(await tokenReq({ email, password }, "password")));
  }

  async function freshToken() {
    let s = getSess();
    if (!s) return null;
    if (Date.now() < s.expires_at - 60000) return s.access_token;
    try {
      s = fromAuth(await tokenReq({ refresh_token: s.refresh_token }, "refresh_token"));
      setSess(s);
      return s.access_token;
    } catch {
      clearSess();
      return null;
    }
  }

  async function rest(path, { method = "GET", body, headers = {} } = {}) {
    const cfg = getCfg();
    const token = await freshToken();
    if (!token) throw new Error("not_signed_in");
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      method,
      headers: { "Content-Type": "application/json", apikey: cfg.key, Authorization: `Bearer ${token}`, ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 204) return null;
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error(j?.message || `Request failed (${res.status})`);
    return j;
  }

  const fetchAll = () => rest("listings?select=*&order=created_at.desc");
  const patchListing = (id, body) =>
    rest(`listings?id=eq.${id}`, { method: "PATCH", body, headers: { Prefer: "return=representation" } });
  const deleteListing = (id) => rest(`listings?id=eq.${id}`, { method: "DELETE" });

  // ---- rendering ----------------------------------------------------------
  let ALL = [];
  const STATUSES = ["new", "interested", "contacted", "toured", "passed"];

  const fmtPrice = (p) => (p == null ? "" : "$" + Number(p).toLocaleString());
  const fmtSpecs = (l) => {
    const bits = [];
    if (l.beds != null) bits.push(`${l.beds} bd`);
    if (l.baths != null) bits.push(`${l.baths} ba`);
    if (l.sqft != null) bits.push(`${Number(l.sqft).toLocaleString()} sqft`);
    return bits.join(" · ");
  };
  const fmtPpsf = (l) => (l.price != null && l.sqft ? `$${(l.price / l.sqft).toFixed(2)}/sqft` : "");
  const fmtDate = (s) => (s ? new Date(s).toLocaleDateString() : "");

  function applyFilters() {
    const status = $("#f-status").value;
    const source = $("#f-source").value;
    const sort = $("#f-sort").value;
    let rows = ALL.filter((l) => (!status || l.status === status) && (!source || l.source === source));
    rows.sort((a, b) => {
      switch (sort) {
        case "created_asc": return new Date(a.created_at) - new Date(b.created_at);
        case "price_asc": return (a.price ?? Infinity) - (b.price ?? Infinity);
        case "price_desc": return (b.price ?? -Infinity) - (a.price ?? -Infinity);
        default: return new Date(b.created_at) - new Date(a.created_at);
      }
    });
    return rows;
  }

  function card(l) {
    const node = document.createElement("article");
    node.className = "card listing";
    node.dataset.status = l.status || "new";

    const img = document.createElement(l.image_url ? "img" : "div");
    img.className = "thumb" + (l.image_url ? "" : " ph");
    if (l.image_url) {
      img.src = l.image_url; img.loading = "lazy"; img.alt = "";
      img.onerror = () => { const ph = document.createElement("div"); ph.className = "thumb ph"; ph.textContent = "no image"; img.replaceWith(ph); };
    } else { img.textContent = "no image"; }

    const body = document.createElement("div");
    body.className = "body";

    const price = document.createElement("div");
    price.className = "price"; price.textContent = fmtPrice(l.price) || "—";
    const ppsf = fmtPpsf(l);
    if (ppsf) { const sub = document.createElement("span"); sub.className = "ppsf"; sub.textContent = ppsf; price.appendChild(sub); }

    const title = document.createElement("div");
    title.className = "title";
    const a = document.createElement("a");
    a.href = l.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.textContent = l.title || "(untitled)";
    title.appendChild(a);

    const specs = document.createElement("div");
    specs.className = "specs";
    const s = fmtSpecs(l);
    if (s) { const span = document.createElement("span"); span.textContent = s; specs.appendChild(span); }
    if (l.location) { const span = document.createElement("span"); span.textContent = l.location; specs.appendChild(span); }

    const meta = document.createElement("div");
    meta.className = "meta";
    const badge = document.createElement("span"); badge.className = "badge"; badge.textContent = l.source || "?";
    const date = document.createElement("span"); date.textContent = "saved " + fmtDate(l.created_at);
    meta.append(badge, date);

    const notes = document.createElement("textarea");
    notes.placeholder = "notes…"; notes.value = l.notes || "";
    notes.addEventListener("change", async () => {
      try { await patchListing(l.id, { notes: notes.value || null }); l.notes = notes.value; flash(notes); }
      catch (e) { alert("Could not save notes: " + e.message); }
    });

    const foot = document.createElement("div");
    foot.className = "foot";
    const sel = document.createElement("select");
    for (const st of STATUSES) {
      const o = document.createElement("option"); o.value = st; o.textContent = st[0].toUpperCase() + st.slice(1);
      if (l.status === st) o.selected = true; sel.appendChild(o);
    }
    sel.addEventListener("change", async () => {
      try { await patchListing(l.id, { status: sel.value }); l.status = sel.value; node.dataset.status = sel.value; flash(sel); }
      catch (e) { alert("Could not update status: " + e.message); }
    });
    const del = document.createElement("button");
    del.className = "del"; del.textContent = "Delete";
    del.addEventListener("click", async () => {
      if (!confirm("Delete this listing?")) return;
      try { await deleteListing(l.id); ALL = ALL.filter((x) => x.id !== l.id); render(); }
      catch (e) { alert("Could not delete: " + e.message); }
    });
    foot.append(sel, del);

    body.append(price, title, specs, meta, notes, foot);
    node.append(img, body);
    return node;
  }

  function flash(el) {
    el.style.outline = "2px solid var(--ok)";
    setTimeout(() => { el.style.outline = ""; }, 600);
  }

  function populateSources() {
    const sel = $("#f-source");
    const current = sel.value;
    const sources = [...new Set(ALL.map((l) => l.source).filter(Boolean))].sort();
    sel.innerHTML = '<option value="">All sources</option>';
    for (const src of sources) {
      const o = document.createElement("option"); o.value = src; o.textContent = src;
      sel.appendChild(o);
    }
    sel.value = current;
  }

  function render() {
    const rows = applyFilters();
    const grid = $("#grid");
    grid.innerHTML = "";
    rows.forEach((l) => grid.appendChild(card(l)));
    $("#count").textContent = `${rows.length} of ${ALL.length}`;
    show($("#empty"), rows.length === 0 && ALL.length > 0);
  }

  async function loadAndRender() {
    $("#load-error").textContent = "";
    try {
      ALL = (await fetchAll()) || [];
      populateSources();
      render();
    } catch (e) {
      if (e.message === "not_signed_in") { showView("auth"); return; }
      $("#load-error").textContent = e.message;
    }
  }

  // ---- wiring -------------------------------------------------------------
  $("#connect-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#cfg-url").value.trim().replace(/\/+$/, "");
    const key = $("#cfg-key").value.trim();
    if (!/^https:\/\/[^/]+\.supabase\.co$/.test(url)) {
      $("#connect-error").textContent = "URL should look like https://xxxxxxxx.supabase.co";
      return;
    }
    setCfg({ url, key });
    boot();
  });

  $("#reset-cfg").addEventListener("click", () => {
    localStorage.removeItem(LS_CFG); clearSess(); boot();
  });

  $("#login").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("#auth-error").textContent = "";
    try { await signIn($("#email").value.trim(), $("#password").value); boot(); }
    catch (err) { $("#auth-error").textContent = err.message; }
  });

  $("#signout").addEventListener("click", () => { clearSess(); boot(); });
  $("#refresh").addEventListener("click", loadAndRender);
  ["#f-status", "#f-source", "#f-sort"].forEach((s) => $(s).addEventListener("change", render));

  async function boot() {
    // When config is baked into config.js there's no "other project" to pick.
    show($("#reset-cfg"), !bakedCfg());
    if (!getCfg()) { showView("connect"); return; }
    const token = await freshToken();
    if (!token) { showView("auth"); return; }
    const sess = getSess();
    $("#who").textContent = sess?.user?.email || "";
    showView("app");
    loadAndRender();
  }

  boot();
})();
