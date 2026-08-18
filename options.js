const providerSelect = document.getElementById("provider");
const apiKeyInput = document.getElementById("apiKey");
const useAICheckbox = document.getElementById("useAI");
const saveBtn = document.getElementById("saveBtn");
const saveStatus = document.getElementById("saveStatus");

async function load() {
  const { provider, apiKey, useAI } = await chrome.storage.local.get(["provider", "apiKey", "useAI"]);
  providerSelect.value = provider || "groq";
  if (apiKey) apiKeyInput.value = apiKey;
  useAICheckbox.checked = !!useAI;
}

saveBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({
    provider: providerSelect.value,
    apiKey: apiKeyInput.value.trim(),
    useAI: useAICheckbox.checked,
  });
  saveStatus.textContent = "Saved!";
  setTimeout(() => (saveStatus.textContent = ""), 1500);
});

load();
