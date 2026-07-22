// Cluely Sales Copilot - Chrome Extension Background Service Worker (Manifest V3)

// Configure the side panel to open automatically when the user clicks the extension action icon
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
  console.error('[ServiceWorker] Failed to set side panel behavior:', err);
});

// Listener for extension installation or updates
chrome.runtime.onInstalled.addListener(() => {
  console.log('[ServiceWorker] Cluely Sales Copilot Extension initialized successfully.');
});
