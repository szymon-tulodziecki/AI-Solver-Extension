console.log("[Content] loaded");

const runtime = typeof browser !== "undefined" ? browser.runtime : chrome.runtime;

let lastSelection = "";

const bubble = document.createElement("div");
bubble.id = "gs-bubble";
bubble.innerHTML = `
  <button id="gs-ask" type="button">
    <span class="gs-icon" aria-hidden="true"></span>
    Ask AI
  </button>
  <div id="gs-status" class="gs-status"></div>
`;
document.body.appendChild(bubble);

const askBtn = bubble.querySelector("#gs-ask");
const statusEl = bubble.querySelector("#gs-status");

function setStatus(text, type) {
  statusEl.textContent = text;
  statusEl.className = `gs-status ${type || ""}`.trim();
  if (text) {
    statusEl.style.display = "block";
  } else {
    statusEl.style.display = "none";
  }
}

function showBubbleAt(rect) {
  if (!rect) return;

  bubble.style.display = "block";
  bubble.style.visibility = "hidden";

  const bubbleRect = bubble.getBoundingClientRect();
  const top = Math.max(8, rect.top + window.scrollY - bubbleRect.height - 10);
  const left = Math.min(
    window.scrollX + window.innerWidth - bubbleRect.width - 8,
    Math.max(8, rect.left + window.scrollX)
  );

  bubble.style.top = `${top}px`;
  bubble.style.left = `${left}px`;
  bubble.style.visibility = "visible";
}

function hideBubble() {
  bubble.style.display = "none";
  setStatus("");
}

function updateSelectionBubble() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    hideBubble();
    return;
  }

  const text = selection.toString().trim();
  if (!text) {
    hideBubble();
    return;
  }

  lastSelection = text;
  const range = selection.rangeCount ? selection.getRangeAt(0) : null;
  const rect = range ? range.getBoundingClientRect() : null;
  showBubbleAt(rect);
}

async function sendAsk(text) {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = runtime.sendMessage({ type: "ASK", text });
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(resolve).catch(reject);
        return;
      }
      runtime.sendMessage({ type: "ASK", text }, (response) => {
        const err = runtime.lastError;
        if (err) reject(new Error(err.message));
        else resolve(response);
      });
    } catch (e) {
      reject(e);
    }
  });
}

document.addEventListener("mouseup", () => setTimeout(updateSelectionBubble, 0));
document.addEventListener("keyup", () => setTimeout(updateSelectionBubble, 0));
document.addEventListener("scroll", hideBubble, { passive: true });
document.addEventListener("click", (e) => {
  if (!bubble.contains(e.target)) hideBubble();
});

askBtn.addEventListener("click", async (e) => {
  e.preventDefault();
  e.stopPropagation();

  if (!lastSelection) {
    setStatus("Select text first.", "error");
    return;
  }

  askBtn.disabled = true;
  setStatus("Sending request...", "info");

  try {
    const response = await sendAsk(lastSelection);
    if (response?.ok) {
      setStatus(response.text || "(empty)", "success");
    } else {
      setStatus(response?.text || "Unknown error", "error");
    }
  } catch (e) {
    setStatus(e?.message || "Communication error", "error");
  } finally {
    askBtn.disabled = false;
  }
});

