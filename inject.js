(function () {
  const { fetch: originalFetch } = window;

  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    const url = args[0];

    if (typeof url !== "string") return response;

    // 1. CLAUDE INTERCEPTION
    if (url.includes("/api/organizations") && url.includes("/usage")) {
      const clone = response.clone();
      clone
        .json()
        .then((data) => {
          window.postMessage({ type: "CLAUDE_USAGE_DATA", data }, "*");
        })
        .catch(() => {});
    }

    if (url.includes("/api/conversations") && url.includes("/completion")) {
      handleStreamResponse(response.clone(), "CLAUDE_STREAM_CHUNK");
    }

    // 2. CHATGPT INTERCEPTION
    if (url.includes("/backend-api/conversation")) {
      handleStreamResponse(response.clone(), "CHATGPT_STREAM_CHUNK");
    }

    // 3. GEMINI INTERCEPTION
    if (url.includes("GeminiUiServer/data/batchedrequest")) {
      const clone = response.clone();
      clone
        .text()
        .then((text) => {
          window.postMessage(
            { type: "GEMINI_BATCHED_RESPONSE", data: text },
            "*",
          );
        })
        .catch(() => {});
    }

    return response;
  };

  // Helper to read active Server-Sent Event (SSE) streams chunk by chunk
  async function handleStreamResponse(responseClone, messageType) {
    try {
      const reader = responseClone.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        window.postMessage({ type: messageType, data: chunk }, "*");
      }
    } catch (e) {
      console.error("[Omni Counter] Error reading stream:", e);
    }
  }
})();
