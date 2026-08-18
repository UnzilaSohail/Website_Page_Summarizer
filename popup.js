const statusEl = document.getElementById("status");
const darkModeBtn = document.getElementById("darkModeBtn");
const summarizeBtn = document.getElementById("summarizeBtn");
const summaryBox = document.getElementById("summaryBox");
const summaryText = document.getElementById("summaryText");
const copyBtn = document.getElementById("copyBtn");
const saveBtn = document.getElementById("saveBtn");
const settingsBtn = document.getElementById("settingsBtn");
const summarySource = document.getElementById("summarySource");

let currentTab = null;
let currentSource = "local";

const SOURCE_LABELS = {
  local: "Local",
  groq: "AI · Groq",
  anthropic: "AI · Anthropic",
};

function setSummary(summary, source) {
  summaryText.textContent = summary;
  currentSource = source;
  summarySource.textContent = SOURCE_LABELS[source] || "";
  summaryBox.classList.remove("hidden");
}

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Injects content.js (idempotent — guarded inside the file) then sends a
// message to it. Surfaces a friendly error on restricted pages
// (chrome://, the Web Store, PDF viewer, etc.) instead of throwing.
async function callContentScript(tabId, message) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  } catch (err) {
    throw new Error("This page can't be accessed by extensions (e.g. chrome:// or the Web Store).");
  }
  return chrome.tabs.sendMessage(tabId, message);
}

async function refreshDarkModeButton(tabId) {
  try {
    const res = await callContentScript(tabId, { action: "getDarkModeState" });
    darkModeBtn.classList.toggle("active", !!res?.enabled);
  } catch {
    // Restricted page — leave the button in its default state.
  }
}

darkModeBtn.addEventListener("click", async () => {
  darkModeBtn.disabled = true;
  try {
    const tab = await getActiveTab();
    const res = await callContentScript(tab.id, { action: "toggleDarkMode" });
    darkModeBtn.classList.toggle("active", !!res?.enabled);
    setStatus(res?.enabled ? "Dark mode on." : "Dark mode off.");
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    darkModeBtn.disabled = false;
  }
});

async function getAISettings() {
  const { provider, apiKey, useAI } = await chrome.storage.local.get(["provider", "apiKey", "useAI"]);
  return { provider: provider || "groq", apiKey, useAI: !!useAI };
}

async function summarizeWithGroq(apiKey, text) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      max_tokens: 300,
      temperature: 0.3,
      messages: [
        {
          role: "user",
          content: `Summarize the following webpage text in 3-4 concise sentences:\n\n${text}`,
        },
      ],
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`API error ${response.status}: ${body.slice(0, 200)}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() || "";
}

async function summarizeWithAnthropic(apiKey, text) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [
        {
          role: "user",
          content: `Summarize the following webpage text in 3-4 concise sentences:\n\n${text}`,
        },
      ],
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`API error ${response.status}: ${body.slice(0, 200)}`);
  }
  const data = await response.json();
  return data.content?.[0]?.text?.trim() || "";
}

async function summarizeWithAI(provider, apiKey, text) {
  return provider === "anthropic" ? summarizeWithAnthropic(apiKey, text) : summarizeWithGroq(apiKey, text);
}

async function saveLastSummary(url, summary, source) {
  await chrome.storage.local.set({ lastSummary: { url, summary, source } });
}

async function loadLastSummary(url) {
  const { lastSummary } = await chrome.storage.local.get("lastSummary");
  if (lastSummary && lastSummary.url === url) {
    setSummary(lastSummary.summary, lastSummary.source || "local");
  }
}

summarizeBtn.addEventListener("click", async () => {
  summarizeBtn.disabled = true;
  summaryBox.classList.add("hidden");
  try {
    const tab = await getActiveTab();
    currentTab = tab;
    setStatus("Extracting text...");
    const extraction = await callContentScript(tab.id, { action: "summarize", maxSentences: 4 });

    if (extraction.error) {
      setStatus(extraction.error, true);
      return;
    }

    let summary = extraction.summary;
    let source = "local";

    const { provider, apiKey, useAI } = await getAISettings();
    if (useAI && apiKey) {
      setStatus("Summarizing with AI...");
      try {
        summary = await summarizeWithAI(provider, apiKey, extraction.text);
        source = provider;
      } catch (err) {
        console.warn("AI summarization failed, falling back to local summary:", err);
        setStatus("AI summary failed, showing local summary instead.", true);
      }
    }

    setSummary(summary, source);
    if (!statusEl.classList.contains("error")) setStatus("Done!");
    await saveLastSummary(tab.url, summary, source);
  } catch (err) {
    setStatus(err.message, true);
  } finally {
    summarizeBtn.disabled = false;
  }
});

copyBtn.addEventListener("click", async () => {
  await navigator.clipboard.writeText(summaryText.textContent);
  const original = copyBtn.textContent;
  copyBtn.textContent = "Copied!";
  setTimeout(() => (copyBtn.textContent = original), 1200);
});

function slugify(title) {
  return (title || "page")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";
}

saveBtn.addEventListener("click", async () => {
  const summary = summaryText.textContent;
  if (!summary) return;

  const title = currentTab?.title || "Untitled page";
  const url = currentTab?.url || "";
  const sourceLabel = SOURCE_LABELS[currentSource] || "Local";
  const date = new Date().toLocaleString();
  const originalLabel = saveBtn.textContent;

  saveBtn.disabled = true;
  saveBtn.textContent = "Saving...";

  let blobUrl;
  try {
    const blob = await window.PageToolkitDocx.buildSummaryDocxBlob({ title, url, date, sourceLabel, summary });
    blobUrl = URL.createObjectURL(blob);
    const filename = `page-summary-${slugify(title)}.docx`;
    await chrome.downloads.download({ url: blobUrl, filename, saveAs: false });
    saveBtn.textContent = "Saved!";
  } catch (err) {
    setStatus(`Couldn't save file: ${err.message}`, true);
  } finally {
    saveBtn.disabled = false;
    setTimeout(() => (saveBtn.textContent = originalLabel), 1200);
    // Keep the blob alive long enough for the browser to finish reading it
    // before we free the memory.
    if (blobUrl) setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
  }
});

settingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

(async function init() {
  const tab = await getActiveTab();
  currentTab = tab;
  if (tab?.id) refreshDarkModeButton(tab.id);
  if (tab?.url) loadLastSummary(tab.url);
})();
