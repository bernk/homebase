// Tiny Supabase client over fetch — no npm dependency, no build step.
// Covers just what the extension needs: password auth (with token refresh)
// and insert/upsert/select on the `listings` table via PostgREST.

const cfg = () => {
  const c = globalThis.RS_CONFIG;
  if (!c?.SUPABASE_URL || !c?.SUPABASE_ANON_KEY) {
    throw new Error("Missing config.js — copy config.example.js and fill it in.");
  }
  return c;
};

const SESSION_KEY = "rs_session";

async function getStored() {
  const { [SESSION_KEY]: s } = await chrome.storage.local.get(SESSION_KEY);
  return s || null;
}
async function setStored(session) {
  await chrome.storage.local.set({ [SESSION_KEY]: session });
}
export async function signOut() {
  await chrome.storage.local.remove(SESSION_KEY);
}

function storeFromAuth(json) {
  // expires_in is seconds from now; keep an absolute timestamp
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_at: Date.now() + (json.expires_in ?? 3600) * 1000,
    user: json.user ?? null
  };
}

async function authFetch(path, body, grant) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = cfg();
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}?grant_type=${grant}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description || json.msg || `Auth failed (${res.status})`);
  return json;
}

export async function signIn(email, password) {
  const json = await authFetch("token", { email, password }, "password");
  const session = storeFromAuth(json);
  await setStored(session);
  return session;
}

async function freshToken() {
  let s = await getStored();
  if (!s) return null;
  if (Date.now() < s.expires_at - 60_000) return s.access_token;
  // refresh
  try {
    const json = await authFetch("token", { refresh_token: s.refresh_token }, "refresh_token");
    s = storeFromAuth(json);
    await setStored(s);
    return s.access_token;
  } catch {
    await signOut();
    return null;
  }
}

export async function currentUser() {
  const s = await getStored();
  if (!s) return null;
  const token = await freshToken();
  return token ? s.user : null;
}

async function rest(path, { method = "GET", body, headers = {} } = {}) {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = cfg();
  const token = await freshToken();
  if (!token) throw new Error("Not signed in.");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message || `Request failed (${res.status})`);
  return json;
}

// Upsert on (source, source_id) so re-saving the same listing updates it.
export async function saveListing(listing) {
  const rows = await rest("listings?on_conflict=source,source_id", {
    method: "POST",
    body: listing,
    headers: { Prefer: "resolution=merge-duplicates,return=representation" }
  });
  return rows?.[0] ?? null;
}

export async function recentListings(limit = 5) {
  return rest(`listings?select=id,title,price,source,status,created_at&order=created_at.desc&limit=${limit}`);
}
