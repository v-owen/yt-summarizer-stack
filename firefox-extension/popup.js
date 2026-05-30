/* popup.js — updated for non-JSON handling */
const STORAGE_KEY_WEBHOOK = "n8n_webhook_url";
const STORAGE_KEY_STYLE   = "summary_style";
const videoBox    = document.getElementById("video-box");
const noVideo     = document.getElementById("no-video");
const vidTitle    = document.getElementById("vid-title");
const vidMeta     = document.getElementById("vid-meta");
const webhookInput= document.getElementById("webhook-url");
const styleSelect = document.getElementById("style");
const summarizeBtn= document.getElementById("summarize");
const statusEl    = document.getElementById("status");
const resultEl    = document.getElementById("result");
let isSending = false;

function setStatus(msg, type = "info") { statusEl.textContent = msg; statusEl.className = type; }

function updateSummarizeButtonState() {
  summarizeBtn.disabled = isSending || !webhookInput.value.trim();
}

async function init() {
  const stored = await browser.storage.local.get([STORAGE_KEY_WEBHOOK, STORAGE_KEY_STYLE]);
  if (stored[STORAGE_KEY_WEBHOOK]) {
    webhookInput.value = stored[STORAGE_KEY_WEBHOOK];
  }
  if (stored[STORAGE_KEY_STYLE]) {
    styleSelect.value = stored[STORAGE_KEY_STYLE];
  }

  webhookInput.addEventListener("input", updateSummarizeButtonState);
  webhookInput.addEventListener("change", updateSummarizeButtonState);
  styleSelect.addEventListener("change", async () => {
    await browser.storage.local.set({ [STORAGE_KEY_STYLE]: styleSelect.value });
  });

  updateSummarizeButtonState();
  setStatus("Ready");
}

summarizeBtn.addEventListener('click', async () => {
  const webhookUrl = webhookInput.value.trim();
  if (!webhookUrl) { setStatus('Please enter your n8n webhook URL.', 'err'); return; }
  isSending = true;
  updateSummarizeButtonState();
  setStatus('Sending...', 'info'); resultEl.style.display='none';
  try {
    await browser.storage.local.set({ [STORAGE_KEY_WEBHOOK]: webhookUrl, [STORAGE_KEY_STYLE]: styleSelect.value });
    const res = await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ style: styleSelect.value }) });
    const text = await res.text();
    let data = null;
    if (text.trim()) { try { data = JSON.parse(text); } catch (_) { data = { summary: text }; } }
    if (!res.ok || data?.error) { throw new Error(data?.error || text || `HTTP ${res.status}`); }
    resultEl.textContent = data?.summary || text || JSON.stringify(data, null, 2);
    resultEl.style.display='block'; setStatus('Summary received', 'ok');
  } catch (e) { setStatus('Error: ' + (e.message || e), 'err'); }
  finally {
    isSending = false;
    updateSummarizeButtonState();
  }
});

init().catch((e) => setStatus('Error: ' + (e.message || e), 'err'));
