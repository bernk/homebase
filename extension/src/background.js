// Minimal service worker. The popup does the real work; this just keeps the
// action enabled and is the place to add context-menu "Save listing" later.
chrome.runtime.onInstalled.addListener(() => {
  // reserved for future setup (context menus, alarms, etc.)
});
