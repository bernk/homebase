// Shared Supabase connection for the dashboard.
//
// Safe to commit: the anon key is public by design, and Row Level Security is
// what protects the data (nothing loads until someone signs in). Fill both in
// and the dashboard works on any browser with zero setup. Leave the placeholders
// and the dashboard falls back to asking for them once per browser.
window.HB_CONFIG = {
  SUPABASE_URL: "https://YOUR-PROJECT.supabase.co",
  SUPABASE_ANON_KEY: "YOUR-ANON-KEY"
};
