// Injected on demand via chrome.scripting.executeScript. Guarded so repeated
// injections (popup click, context menu, keyboard shortcut) don't register
// duplicate message listeners.
if (!window.__pageToolkitInjected) {
  window.__pageToolkitInjected = true;

  const STOPWORDS = new Set([
    "the","a","an","and","or","but","of","to","in","on","for","with","is","are",
    "was","were","be","been","being","this","that","these","those","it","its",
    "as","at","by","from","into","about","than","then","so","if","not","no",
    "we","you","they","he","she","i","their","our","your","his","her","them",
    "will","would","can","could","should","also","just","more","most","such",
    "which","who","what","when","where","why","how","there","here","all","any"
  ]);

  function toggleDarkMode() {
    const existing = document.getElementById("__pageToolkitDarkMode");
    if (existing) {
      existing.remove();
      return { enabled: false };
    }
    const style = document.createElement("style");
    style.id = "__pageToolkitDarkMode";
    style.textContent = `
      html {
        filter: invert(1) hue-rotate(180deg) !important;
        background: #fff !important;
      }
      img, video, iframe, svg, picture, canvas {
        filter: invert(1) hue-rotate(180deg) !important;
      }
    `;
    document.documentElement.appendChild(style);
    return { enabled: true };
  }

  function isDarkModeEnabled() {
    return !!document.getElementById("__pageToolkitDarkMode");
  }

  function extractPageText() {
    const paragraphs = Array.from(document.querySelectorAll("p"))
      .map((p) => p.innerText.trim())
      .filter((text) => text.length > 40);
    let text = paragraphs.join(" ").replace(/\s+/g, " ").trim();

    // Many sites (SPAs, document viewers) don't lay body copy out in <p>
    // tags at all. Fall back to the page's rendered text (which already
    // excludes hidden/display:none elements) and drop short nav/menu lines.
    if (text.length < 200) {
      const bodyText = (document.body.innerText || "")
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line.length > 30)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (bodyText.length > text.length) text = bodyText;
    }

    return text.slice(0, 8000);
  }

  function splitSentences(text) {
    return text
      .replace(/([.!?])\s+(?=[A-Z0-9"'])/g, "$1|")
      .split("|")
      .map((s) => s.trim())
      .filter((s) => s.length > 20);
  }

  // Simple word-frequency extractive summarizer: score each sentence by the
  // frequency of its (non-stopword) words, then keep the top-scoring
  // sentences in their original order so the summary still reads naturally.
  function summarizeText(text, maxSentences = 4) {
    const sentences = splitSentences(text);
    if (sentences.length === 0) return "";
    if (sentences.length <= maxSentences) return sentences.join(" ");

    const freq = {};
    for (const sentence of sentences) {
      const words = sentence.toLowerCase().match(/[a-z']{3,}/g) || [];
      for (const w of words) {
        if (STOPWORDS.has(w)) continue;
        freq[w] = (freq[w] || 0) + 1;
      }
    }

    const scored = sentences.map((sentence, index) => {
      const words = sentence.toLowerCase().match(/[a-z']{3,}/g) || [];
      let score = 0;
      for (const w of words) {
        if (!STOPWORDS.has(w)) score += freq[w] || 0;
      }
      score = words.length ? score / words.length : 0;
      // Slight boost for earlier sentences (leads tend to carry the gist).
      score *= 1 + Math.max(0, (sentences.length - index) / sentences.length) * 0.15;
      return { sentence, index, score };
    });

    const top = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, maxSentences)
      .sort((a, b) => a.index - b.index);

    return top.map((s) => s.sentence).join(" ");
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === "toggleDarkMode") {
      sendResponse(toggleDarkMode());
    } else if (message.action === "getDarkModeState") {
      sendResponse({ enabled: isDarkModeEnabled() });
    } else if (message.action === "summarize") {
      const text = extractPageText();
      if (!text) {
        sendResponse({ error: "No readable content found on this page." });
      } else {
        sendResponse({
          text,
          summary: summarizeText(text, message.maxSentences || 4),
        });
      }
    }
    return true;
  });
}
