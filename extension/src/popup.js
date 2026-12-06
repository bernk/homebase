import { signIn, signOut, currentUser, saveListing, recentListings } from "./lib/supabase.js";

const $ = (sel) => document.querySelector(sel);
const show = (el, on = true) => el.classList.toggle("hidden", !on);

const views = { auth: $("#auth"), main: $("#main") };
function showView(name) {
  for (const [k, el] of Object.entries(views)) show(el, k === name);
}

// ---- extraction ----------------------------------------------------------
async function extractActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return { ok: false, reason: "no_tab" };
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["src/content/extract.js"]
    });
    return res?.result ?? { ok: false, reason: "no_result" };
  } catch (e) {
    return { ok: false, reason: "inject_failed", message: String(e?.message || e) };
  }
}

function fillForm(data) {
  const f = $("#listing");
  for (const [k, v] of Object.entries(data)) {
    if (f.elements[k]) f.elements[k].value = v ?? "";
  }
}

function readForm() {
  const f = $("#listing");
  const num = (v) => (v === "" || v == null ? null : Number(v));
  return {
    source: f.source.value,
    source_id: f.source_id.value || null,
    url: f.url.value,
    title: f.title.value || null,
    price: num(f.price.value),
    location: f.location.value || null,
    beds: num(f.beds.value),
    baths: num(f.baths.value),
    sqft: num(f.sqft.value),
    image_url: f.image_url.value || null,
    description: f.description.value || null,
    status: f.status.value,
    notes: f.notes.value || null
  };
}

async function renderRecent() {
  try {
    const rows = await recentListings(5);
    const ul = $("#recent-list");
    ul.innerHTML = "";
    for (const r of rows) {
      const li = document.createElement("li");
      const price = r.price != null ? `$${Number(r.price).toLocaleString()}` : "";
      li.innerHTML = `<span class="t"></span><span></span>`;
      li.children[0].textContent = r.title || "(untitled)";
      li.children[1].textContent = price;
      ul.appendChild(li);
    }
  } catch { /* non-fatal */ }
}

// ---- wiring ---------------------------------------------------------------
$("#login").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#auth-error").textContent = "";
  try {
    await signIn($("#email").value.trim(), $("#password").value);
    await boot();
  } catch (err) {
    $("#auth-error").textContent = err.message;
  }
});

$("#signout").addEventListener("click", async () => {
  await signOut();
  showView("auth");
});

$("#listing").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("#status-msg");
  const btn = $("#save");
  btn.disabled = true;
  msg.className = "status";
  msg.textContent = "Saving…";
  try {
    const saved = await saveListing(readForm());
    msg.className = "status ok";
    msg.textContent = saved ? "Saved ✓" : "Saved.";
    await renderRecent();
  } catch (err) {
    msg.className = "status error";
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

async function boot() {
  let user;
  try {
    user = await currentUser();
  } catch (err) {
    // config missing, etc.
    $("#auth-error").textContent = err.message;
    showView("auth");
    return;
  }
  if (!user) { showView("auth"); return; }

  showView("main");
  $("#who").textContent = user.email || "signed in";
  renderRecent();

  const result = await extractActiveTab();
  if (result.ok) {
    show($("#unsupported"), false);
    show($("#listing"), true);
    fillForm(result.data);
  } else {
    show($("#listing"), false);
    show($("#unsupported"), true);
    if (result.reason !== "unsupported_site" && result.message) {
      $("#status-msg").textContent = result.message;
    }
  }
}

boot();
