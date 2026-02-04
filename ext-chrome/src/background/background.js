console.log("[CHROME BG] loaded");

const DEFAULTS = {
  provider: "gemini",
  apiKey: "",
  model: "gemini-2.5-flash-lite"
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== "ASK") return;

  (async () => {
    const opts = await chrome.storage.sync.get(DEFAULTS);
    const provider = opts.provider || "gemini";
    const apiKey = String(opts.apiKey || "").trim();
    const model = String(opts.model || "").trim();

    if (!apiKey) return { ok: false, text: "Missing apiKey in storage.sync" };
    if (!model) return { ok: false, text: "Missing model in storage.sync" };

    const { url, options } = buildRequest(provider, apiKey, model, String(msg.text || ""));
    const r = await fetch(url, options);
    const data = await r.json().catch(() => ({}));

    if (!r.ok || data?.error) return { ok: false, text: data?.error?.message || `HTTP ${r.status}` };
    const out = parseResponse(provider, data);
    return { ok: true, text: out || "" };
  })()
    .then(sendResponse)
    .catch(e => sendResponse({ ok: false, text: e?.message || String(e) }));

  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.runtime.openOptionsPage();
});

function buildRequest(provider, apiKey, model, text) {
  if (provider === "gemini") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    return {
      url,
      options: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: String(text || "") }] }] })
      }
    };
  }

  const base = provider === "openai"
    ? "https://api.openai.com/v1"
    : provider === "groq"
      ? "https://api.groq.com/openai/v1"
      : "https://openrouter.ai/api/v1";

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = "https://example.com";
    headers["X-Title"] = "AI Solver";
  }

  return {
    url: `${base}/chat/completions`,
    options: {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: String(text || "") }]
      })
    }
  };
}

function parseResponse(provider, data) {
  if (provider === "gemini") {
    return data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  }
  return data?.choices?.[0]?.message?.content || "";
}
