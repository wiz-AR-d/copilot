// CloseIQ Chrome Extension Content Script
// Facilitates real-time SSO login/logout session synchronization between the extension and web dashboard

// 1. Listen for Auth changes from the Web Dashboard and save to chrome.storage.local
window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  if (event.data && event.data.type === 'CLOSEIQ_AUTH_CHANGE') {
    const session = event.data.session;
    chrome.storage.local.set({ closeiq_session: session }, () => {
      console.log("[CloseIQ Bridge] Session updated from web page:", session ? "Logged In" : "Logged Out");
    });
  }
});

// 2. Listen for Auth changes from the Extension sidepanel and forward to Web Dashboard
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.closeiq_session) {
    const newSession = changes.closeiq_session.newValue;
    console.log("[CloseIQ Bridge] Auth change detected from extension, sending sync to web page");
    window.postMessage({ type: 'CLOSEIQ_AUTH_SYNC_FROM_EXTENSION', session: newSession }, '*');
  }
});

// 3. On load, send the extension's active session to the web dashboard to auto-login if available
chrome.storage.local.get(['closeiq_session'], (result) => {
  if (result.closeiq_session) {
    console.log("[CloseIQ Bridge] Initial session found in extension, syncing on load");
    // Wait a brief moment for the page scripts to load and listen
    setTimeout(() => {
      window.postMessage({ type: 'CLOSEIQ_AUTH_SYNC_FROM_EXTENSION', session: result.closeiq_session }, '*');
    }, 800);
  }
});
