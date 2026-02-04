const DEFAULTS = {
  provider: "gemini",
  apiKey: "",
  model: "gemini-2.5-flash-lite"
};

const PROVIDER_DEFAULT_MODEL = {
  gemini: "gemini-2.5-flash-lite",
  groq: "llama-3.1-8b-instant",
  openrouter: "openai/gpt-4o-mini",
  openai: "gpt-4o-mini"
};

const providerSelect = document.getElementById("provider");
const apiKeyInput = document.getElementById("apiKey");
const modelSelect = document.getElementById("model");
const modelCustomInput = document.getElementById("modelCustom");
const reloadModelsBtn = document.getElementById("reloadModels");
const saveBtn = document.getElementById("save");
const testBtn = document.getElementById("test");
const statusDiv = document.getElementById("status");

chrome.storage.sync.get(DEFAULTS, async (items) => {
  providerSelect.value = items.provider || DEFAULTS.provider;
  apiKeyInput.value = items.apiKey || "";
  await loadModels(providerSelect.value, apiKeyInput.value, items.model || "");
});

providerSelect.addEventListener("change", async () => {
  await loadModels(providerSelect.value, apiKeyInput.value, "");
});

apiKeyInput.addEventListener("blur", async () => {
  await loadModels(providerSelect.value, apiKeyInput.value, getSelectedModel());
});

reloadModelsBtn.addEventListener("click", async () => {
  await loadModels(providerSelect.value, apiKeyInput.value, getSelectedModel());
});

modelSelect.addEventListener("change", () => {
  if (modelSelect.value === "__custom__") {
    modelCustomInput.classList.remove("hidden");
    modelCustomInput.focus();
  } else {
    modelCustomInput.classList.add("hidden");
    modelCustomInput.value = modelSelect.value;
  }
});

saveBtn.addEventListener("click", () => {
  const apiKey = apiKeyInput.value.trim();
  const provider = providerSelect.value;
  const model = getSelectedModel();

  if (!apiKey) {
    showStatus("API Key cannot be empty.", "error");
    return;
  }

  if (!model) {
    showStatus("Model cannot be empty.", "error");
    return;
  }

  chrome.storage.sync.set({ provider, apiKey, model }, () => {
    showStatus("✓ Settings saved", "success");
  });
});

testBtn.addEventListener("click", async () => {
  const apiKey = apiKeyInput.value.trim();
  const provider = providerSelect.value;
  const model = getSelectedModel();

  if (!apiKey) {
    showStatus("Set the API Key before testing.", "error");
    return;
  }

  if (!model) {
    showStatus("Model cannot be empty.", "error");
    return;
  }

  showStatus("Testing API...", "info");
  testBtn.disabled = true;

  try {
    const { url, options } = buildRequest(provider, apiKey, model, "test");
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));

    if (!response.ok || data?.error) {
      showStatus(`✗ API error: ${data?.error?.message || `HTTP ${response.status}`}`, "error");
    } else {
      showStatus("✓ API works!", "success");
    }
  } catch (e) {
    showStatus(`✗ Error: ${e.message}`, "error");
  } finally {
    testBtn.disabled = false;
  }
});

function getSelectedModel() {
  if (modelSelect.value === "__custom__") {
    return modelCustomInput.value.trim();
  }
  return modelSelect.value;
}

async function loadModels(provider, apiKey, preferred) {
  showStatus("Loading models...", "info");
  let models = [];
  try {
    models = await fetchModels(provider, apiKey);
  } catch (e) {
    models = [];
  }

  if (!models.length) {
    const fallback = PROVIDER_DEFAULT_MODEL[provider] || DEFAULTS.model;
    setModelOptions([fallback], preferred || fallback);
    showStatus("Models loaded (fallback).", "info");
    return;
  }

  setModelOptions(models, preferred);
  showStatus("Models loaded.", "info");
}

function setModelOptions(models, preferred) {
  const unique = Array.from(new Set(models)).sort();
  modelSelect.innerHTML = "";
  unique.forEach((id) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = id;
    modelSelect.appendChild(opt);
  });

  const customOpt = document.createElement("option");
  customOpt.value = "__custom__";
  customOpt.textContent = "Custom...";
  modelSelect.appendChild(customOpt);

  const pick = preferred || unique[0] || "";
  if (pick && unique.includes(pick)) {
    modelSelect.value = pick;
    modelCustomInput.classList.add("hidden");
    modelCustomInput.value = pick;
  } else {
    modelSelect.value = "__custom__";
    modelCustomInput.classList.remove("hidden");
    modelCustomInput.value = pick || "";
  }
}

async function fetchModels(provider, apiKey) {
  if (provider === "gemini") {
    if (!apiKey) return [];
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url);
    const data = await r.json().catch(() => ({}));
    const list = (data?.models || []).map((m) => m?.name || "").filter(Boolean);
    return list.map((n) => n.replace(/^models\//, ""));
  }

  const cfg = getOpenAICompatibleProvider(provider, apiKey);
  if (!cfg) return [];
  if (!apiKey && provider !== "openrouter") return [];

  const r = await fetch(cfg.modelsUrl, {
    headers: cfg.headers
  });
  const data = await r.json().catch(() => ({}));
  return (data?.data || []).map((m) => m?.id).filter(Boolean);
}

function getOpenAICompatibleProvider(provider, apiKey) {
  if (provider === "openai") {
    return {
      modelsUrl: "https://api.openai.com/v1/models",
      headers: { Authorization: `Bearer ${apiKey}` }
    };
  }
  if (provider === "groq") {
    return {
      modelsUrl: "https://api.groq.com/openai/v1/models",
      headers: { Authorization: `Bearer ${apiKey}` }
    };
  }
  if (provider === "openrouter") {
    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    headers["HTTP-Referer"] = location.origin;
    headers["X-Title"] = "AI Solver";
    return {
      modelsUrl: "https://openrouter.ai/api/v1/models",
      headers
    };
  }
  return null;
}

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
    headers["HTTP-Referer"] = location.origin;
    headers["X-Title"] = "AI Solver";
  }

  return {
    url: `${base}/chat/completions`,
    options: {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: String(text || "") }],
        max_tokens: 32
      })
    }
  };
}

function showStatus(message, type) {
  statusDiv.textContent = message;
  statusDiv.className = `status show ${type}`;
  setTimeout(() => {
    statusDiv.classList.remove("show");
  }, 4000);
}
