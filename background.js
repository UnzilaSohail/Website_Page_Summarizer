const MENU_TOGGLE_DARK = "page-toolkit-toggle-dark";
const MENU_SUMMARIZE = "page-toolkit-summarize";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_TOGGLE_DARK,
    title: "Toggle Dark Mode",
    contexts: ["page"],
  });
  chrome.contextMenus.create({
    id: MENU_SUMMARIZE,
    title: "Summarize This Page",
    contexts: ["page"],
  });
});

async function injectAndSend(tabId, message) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  return chrome.tabs.sendMessage(tabId, message);
}

async function handleToggleDarkMode(tab) {
  if (!tab?.id) return;
  try {
    await injectAndSend(tab.id, { action: "toggleDarkMode" });
  } catch (err) {
    console.warn("Dark mode toggle failed:", err);
  }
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
        { role: "user", content: `Summarize the following webpage text in 3-4 concise sentences:\n\n${text}` },
      ],
    }),
  });
  if (!response.ok) throw new Error(`API error ${response.status}`);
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
        { role: "user", content: `Summarize the following webpage text in 3-4 concise sentences:\n\n${text}` },
      ],
    }),
  });
  if (!response.ok) throw new Error(`API error ${response.status}`);
  const data = await response.json();
  return data.content?.[0]?.text?.trim() || "";
}

async function summarizeWithAI(provider, apiKey, text) {
  return provider === "anthropic" ? summarizeWithAnthropic(apiKey, text) : summarizeWithGroq(apiKey, text);
}

async function handleSummarize(tab) {
  if (!tab?.id) return;
  try {
    const result = await injectAndSend(tab.id, { action: "summarize", maxSentences: 4 });
    if (result.error) {
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icons/icon128.png",
        title: "Page Toolkit",
        message: result.error,
      });
      return;
    }

    let summary = result.summary;
    const { provider, apiKey, useAI } = await chrome.storage.local.get(["provider", "apiKey", "useAI"]);
    if (useAI && apiKey) {
      try {
        summary = await summarizeWithAI(provider || "groq", apiKey, result.text);
      } catch (err) {
        console.warn("AI summarization failed, using local summary:", err);
      }
    }

    await chrome.storage.local.set({ lastSummary: { url: tab.url, summary } });
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Page Summary",
      message: summary.slice(0, 280),
    });
  } catch (err) {
    console.warn("Summarize failed:", err);
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "Page Toolkit",
      message: "This page can't be accessed by extensions.",
    });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_TOGGLE_DARK) handleToggleDarkMode(tab);
  if (info.menuItemId === MENU_SUMMARIZE) handleSummarize(tab);
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === "toggle-dark-mode") handleToggleDarkMode(tab);
  if (command === "summarize-page") handleSummarize(tab);
});
