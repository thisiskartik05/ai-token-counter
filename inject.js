(function () {
  const { fetch: originalFetch } = window;

  window.fetch = async (...args) => {
    let url = "";
    if (typeof args[0] === "string") {
      url = args[0];
    } else if (args[0] && args[0].url) {
      url = args[0].url;
    }

    const response = await originalFetch(...args);
    if (!url) return response;

    // ChatGPT Stream Interception
    if (url.includes("/backend-api/conversation")) {
      handleStream(response.clone(), "CHATGPT_STREAM");
    }

    // Claude Stream Interception
    if (url.includes("/api/") && url.includes("/completion")) {
      handleStream(response.clone(), "CLAUDE_STREAM");
    }

    return response;
  };

  async function handleStream(responseClone, type) {
    try {
      const reader = responseClone.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();

        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;

          let rawJson = cleanLine;
          if (cleanLine.startsWith("data: ")) {
            rawJson = cleanLine.substring(6).trim();
          }

          if (rawJson === "[DONE]") continue;

          try {
            const parsed = JSON.parse(rawJson);
            window.postMessage({ type, data: parsed }, "*");
          } catch (e) {}
        }
      }
    } catch (err) {
      console.error("[Omni Counter] Stream error:", err);
    }
  }
})();
