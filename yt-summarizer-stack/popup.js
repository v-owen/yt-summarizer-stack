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
let activeVideo = null;

function setStatus(msg, type = "info") { statusEl.textContent = msg; statusEl.className = type; }

function updateSummarizeButtonState() {
  summarizeBtn.disabled = isSending || !webhookInput.value.trim() || !activeVideo;
}

function extractYouTubeVideoId(urlString) {
  try {
    const url = new URL(urlString);

    if (url.hostname === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] || "";
    }

    if (url.pathname === "/watch") {
      return url.searchParams.get("v") || "";
    }

    const shortsMatch = url.pathname.match(/^\/shorts\/([^/?#]+)/);
    if (shortsMatch) {
      return shortsMatch[1] || "";
    }

    const embedMatch = url.pathname.match(/^\/embed\/([^/?#]+)/);
    if (embedMatch) {
      return embedMatch[1] || "";
    }

    return url.searchParams.get("v") || "";
  } catch (_) {
    return "";
  }
}

function formatVideoMeta(tabUrl) {
  try {
    const url = new URL(tabUrl);
    if (url.hostname === "youtu.be") {
      return `youtu.be/${url.pathname.split("/").filter(Boolean)[0] || ""}`;
    }
    if (url.pathname === "/watch") {
      return `watch?v=${url.searchParams.get("v") || ""}`;
    }
    if (url.pathname.startsWith("/shorts/")) {
      return `shorts/${url.pathname.split("/").filter(Boolean)[1] || ""}`;
    }
    return url.href;
  } catch (_) {
    return tabUrl;
  }
}

async function loadActiveVideo() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || "";
  const videoId = extractYouTubeVideoId(url);

  if (!videoId) {
    activeVideo = null;
    videoBox.style.display = "none";
    noVideo.style.display = "block";
    noVideo.textContent = url ? "⚠ Open a YouTube video first" : "⚠ No active tab URL available";
    updateSummarizeButtonState();
    return;
  }

  activeVideo = { url, videoId, title: tab?.title || "YouTube video" };
  vidTitle.textContent = activeVideo.title;
  vidMeta.textContent = `${formatVideoMeta(url)} • videoId=${videoId}`;
  videoBox.style.display = "block";
  noVideo.style.display = "none";
  updateSummarizeButtonState();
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
  await loadActiveVideo();
}

summarizeBtn.addEventListener('click', async () => {
  const webhookUrl = webhookInput.value.trim();
  if (!webhookUrl) { setStatus('Please enter your n8n webhook URL.', 'err'); return; }
  if (!activeVideo) { setStatus('Open a YouTube video first.', 'err'); return; }
  isSending = true;
  updateSummarizeButtonState();
  setStatus('Sending...', 'info'); resultEl.style.display='none';
  try {
    await browser.storage.local.set({ [STORAGE_KEY_WEBHOOK]: webhookUrl, [STORAGE_KEY_STYLE]: styleSelect.value });
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        style: styleSelect.value,
        videoId: activeVideo.videoId,
        videoUrl: activeVideo.url,
        videoTitle: activeVideo.title,
      }),
    });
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
