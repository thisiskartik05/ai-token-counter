// Background service worker initialization
chrome.runtime.onInstalled.addListener(() => {
  console.log(
    "[Omni Counter] Extension successfully installed and initialized.",
  );
});

// Listener for tracking tab updates to handle SPA navigation changes smoothly
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    if (
      tab.url.includes("chatgpt.com") ||
      tab.url.includes("claude.ai") ||
      tab.url.includes("gemini.google.com")
    ) {
      console.log(`[Omni Counter] Active AI session detected on tab: ${tabId}`);
    }
  }
});
