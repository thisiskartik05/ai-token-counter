// 1. Inject the interceptor file
const script = document.createElement("script");
script.src = chrome.runtime.getURL("inject.js");
(document.head || document.documentElement).appendChild(script);
script.onload = () => script.remove();

// 2. UI Dashboard Setup
let counterUi = null;
let currentTokenCount = 0;
let cacheTimerInterval = null;
let cacheExpiresAt = 0;

function createUiIfNeeded() {
  if (counterUi) return;

  counterUi = document.createElement("div");
  counterUi.id = "omni-counter-ui";
  counterUi.style.cssText = `
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px;
    background: rgba(30, 30, 30, 0.5);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    font-family: var(--font-claude-message, ui-sans-serif, system-ui, sans-serif);
    font-size: 13px;
    color: #e5e7eb;
    margin-left: auto;
    min-width: 175px;
  `;

  counterUi.innerHTML = `
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
      <div style="display: flex; flex-direction: column;">
        <span style="color: #a1a1aa; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px;">Context Used</span>
        <div style="display: flex; align-items: center; gap: 4px;">
          <span id="omni-token-count" style="font-weight: 500;">0</span>
          <span style="color: #52525b; font-size: 11px;">/ 200k</span>
        </div>
      </div>
      <div style="width: 60px; height: 6px; background: #27272a; border-radius: 4px; overflow: hidden;">
        <div id="omni-progress-fill" style="width: 0%; height: 100%; background: #d97757; transition: width 0.3s ease;"></div>
      </div>
    </div>

    <div style="height: 1px; background: rgba(255,255,255,0.05); width: 100%;"></div>

    <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px;">
      <div style="display: flex; flex-direction: column;">
        <span style="color: #a1a1aa; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px;">Session Limit</span>
        <span id="omni-usage-text" style="font-weight: 500; font-size: 11px;">Fetching...</span>
      </div>
      <div style="width: 60px; height: 6px; background: #27272a; border-radius: 4px; overflow: hidden;">
        <div id="omni-usage-fill" style="width: 0%; height: 100%; background: #3b82f6; transition: width 0.5s ease;"></div>
      </div>
    </div>

    <div id="omni-divider-2" style="display: none; height: 1px; background: rgba(255,255,255,0.05); width: 100%;"></div>

    <div id="omni-cache-row" style="display: none; align-items: center; justify-content: space-between;">
      <span style="color: #a1a1aa; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px;">Cache Lifespan</span>
      <span id="omni-cache-clock" style="font-weight: bold; font-size: 11px; color: #a6e3a1;">5:00</span>
    </div>
  `;
}

// 3. UI Attachment
function attachToClaudeUI() {
  const modelSelector = document.querySelector(
    '[data-testid="model-selector-dropdown"]',
  );
  if (modelSelector && counterUi) {
    const toolbarRow = modelSelector.parentElement.parentElement;
    if (toolbarRow && !toolbarRow.contains(counterUi)) {
      toolbarRow.appendChild(counterUi);
    }
  }
}

// 4. Usage Fetcher (Syntax fixed!)
async function fetchClaudeUsage() {
  try {
    const orgCookie = document.cookie
      .split("; ")
      .find((row) => row.startsWith("lastActiveOrg="));
    if (!orgCookie) return;
    const orgId = orgCookie.split("=")[1];

    const res = await fetch(
      `https://claude.ai/api/organizations/${orgId}/usage`,
    );
    if (!res.ok) return;
    const data = await res.json();

    if (data && data.five_hour) {
      updateUsageUI(data.five_hour.utilization);
    }
  } catch (err) {
    console.error("[Omni Counter] Usage fetch error:", err);
  }
}

function updateUsageUI(utilizationPercentage) {
  const label = document.getElementById("omni-usage-text");
  const fill = document.getElementById("omni-usage-fill");

  if (label && fill) {
    const displayPct = Math.round(utilizationPercentage * 10) / 10;
    label.innerText = `${displayPct}%`;
    fill.style.width = `${Math.min(utilizationPercentage, 100)}%`;

    if (utilizationPercentage >= 95) {
      fill.style.background = "#ef4444";
      label.style.color = "#ef4444";
    } else {
      fill.style.background = "#3b82f6";
      label.style.color = "#e5e7eb";
    }
  }
}

// 5. Cache Countdown Timer Engine
function startCacheCountdown() {
  cacheExpiresAt = Date.now() + 5 * 60 * 1000;

  document.getElementById("omni-divider-2").style.display = "block";
  document.getElementById("omni-cache-row").style.display = "flex";

  if (cacheTimerInterval) clearInterval(cacheTimerInterval);

  cacheTimerInterval = setInterval(() => {
    const timeLeft = cacheExpiresAt - Date.now();

    if (timeLeft <= 0) {
      clearInterval(cacheTimerInterval);
      document.getElementById("omni-divider-2").style.display = "none";
      document.getElementById("omni-cache-row").style.display = "none";
      return;
    }

    const minutes = Math.floor(timeLeft / 60000);
    const seconds = Math.floor((timeLeft % 60000) / 1000);

    const clockLabel = document.getElementById("omni-cache-clock");
    if (clockLabel) {
      clockLabel.innerText = `${minutes}:${seconds.toString().padStart(2, "0")}`;
      clockLabel.style.color = minutes < 1 ? "#f9e2af" : "#a6e3a1";
    }
  }, 1000);
}

// 6. Polling & Streams
setInterval(() => {
  createUiIfNeeded();
  attachToClaudeUI();
}, 1000);

setTimeout(fetchClaudeUsage, 1500);
setInterval(fetchClaudeUsage, 60000);

// Accumulator variables
let accumulatedText = "";
let chatgptAccumulatedText = "";

window.addEventListener("message", (event) => {
  if (event.source !== window) return;
  const chunkData = event.data.data;

  // --- CLAUDE PARSING ---
  if (event.data.type === "CLAUDE_STREAM") {
    // WIPE the accumulator clean when a new message starts
    if (chunkData?.type === "message_start") {
      accumulatedText = "";
      updateMetrics(" ");
    }

    // Start timer and refresh usage when the stream ends
    if (
      chunkData?.type === "message_stop" ||
      (chunkData?.type === "ping" && accumulatedText.length > 0)
    ) {
      startCacheCountdown();
      fetchClaudeUsage();
    }

    // Append text
    if (chunkData?.completion) {
      accumulatedText += chunkData.completion;
      updateMetrics(accumulatedText);
    } else if (chunkData?.completion_delta?.text) {
      accumulatedText += chunkData.completion_delta.text;
      updateMetrics(accumulatedText);
    } else if (chunkData?.delta?.text) {
      accumulatedText += chunkData.delta.text;
      updateMetrics(accumulatedText);
    }
  }

  // --- CHATGPT PARSING ---
  if (event.data.type === "CHATGPT_STREAM") {
    const parts = chunkData?.message?.content?.parts;
    const deltaText = chunkData?.message?.content?.delta;

    // Format A sends the full string every time, no accumulation needed
    if (parts && parts.length > 0 && typeof parts[0] === "string") {
      updateMetrics(parts[0]);
    }
    // Format B sends deltas. We'd need to wipe `chatgptAccumulatedText` on new messages here too.
    else if (deltaText && typeof deltaText === "string") {
      chatgptAccumulatedText += deltaText;
      updateMetrics(chatgptAccumulatedText);
    }
  }
});

function updateMetrics(text) {
  if (!text) return;
  currentTokenCount = Math.ceil(text.length / 4);
  const percentage = Math.min((currentTokenCount / 200000) * 100, 100);

  const label = document.getElementById("omni-token-count");
  const fill = document.getElementById("omni-progress-fill");

  if (label && fill) {
    label.innerText = currentTokenCount.toLocaleString();
    fill.style.width = `${percentage}%`;
    fill.style.background = percentage > 90 ? "#ef4444" : "#d97757";
  }
}
