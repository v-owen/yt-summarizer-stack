/* popup.js — YT Summarizer Firefox Extension */

const STORAGE_KEY_WEBHOOK = "n8n_webhook_url";
const STORAGE_KEY_STYLE   = "summary_style";

// --- DOM refs ---
const videoBox    = document.getElementById("video-box");
const noVideo     = document.getElementById("no-video");
const vidTitle    = document.getElementById("vid-title");
const vidMeta     = document.getElementById("vid-meta");
const webhookInput= document.getElementById("webhook-url");
const styleSelect = document.getElementById("style");
const summarizeBtn= document.getElementById("summarize");
const statusEl    = document.getElementById("status");
const resultEl    = document.getElementById("result");

// --- Helpers ---
function setStatus(msg, type = "info") {
  statusEl.textContent = msg;
  statusEl.className = type;
}

function extractVideoId(url) {
  try {
    const u = new URL(url);
    // Standard watch URL: youtube.com/watch?v=ID
    if (u.hostname.includes("youtube.com") && u.searchParams.get("v")) {
      return u.searchParams.get("v");
    }
    // Short URL: youtu.be/ID
    if (u.hostname === "youtu.be") {
      return u.pathname.slice(1).split("?")[0];
    }
    // Embedded: youtube.com/embed/ID
    const embedMatch = u.pathname.match(/^\/embed\/([^/?]+)/);
    if (embedMatch) return embedMatch[1];
  } catch (_) { /* ignore */ }
  return null;
}

function getChannelFromPage() {
  // Injected into the active tab to scrape title / channel
  // Returns { title, channel }
  const title   = document.title.replace(" - YouTube", "").trim();
  const channel = document.querySelector(
    "#channel-name a, #owner-name a, ytd-channel-name a"
  )?.textContent?.trim() || "";
  return { title, channel };
}

// --- Init: load saved prefs & get current tab ---
async function init() {
  const saved = await browser.storage.local.get([STORAGE_KEY_WEBHOOK, STORAGE_KEY_STYLE]);
  if (saved[STORAGE_KEY_WEBHOOK]) webhookInput.value = saved[STORAGE_KEY_WEBHOOK];
  if (saved[STORAGE_KEY_STYLE])   styleSelect.value  = saved[STORAGE_KEY_STYLE];

  // Get active tab
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const videoId = tab?.url ? extractVideoId(tab.url) : null;

  if (!videoId) {
    noVideo.style.display = "block";
    setStatus("No YouTube video detected.", "err");
    return;
  }

  // Scrape title/channel from the live page DOM
  let title = "", channel = "";
  try {
    const [result] = await browser.tabs.executeScript(tab.id, {
      code: `(${getChannelFromPage.toString()})()`
    });
    title   = result?.title   || tab.title.replace(" - YouTube", "").trim();
    channel = result?.channel || "";
  } catch (_) {
    title = tab.title.replace(" - YouTube", "").trim();
  }

  videoBox.style.display = "block";
  vidTitle.textContent   = title || videoId;
  vidMeta.textContent    = channel ? `Channel: ${channel}` : `Video ID: ${videoId}`;

  // Store for use in summarize
  summarizeBtn.dataset.videoId = videoId;
  summarizeBtn.dataset.title   = title;
  summarizeBtn.dataset.channel = channel;
  summarizeBtn.disabled        = false;

  setStatus("Ready — click Summarize.");
}

// --- Save prefs on change ---
webhookInput.addEventListener("change", () => {
  browser.storage.local.set({ [STORAGE_KEY_WEBHOOK]: webhookInput.value.trim() });
});
styleSelect.addEventListener("change", () => {
  browser.storage.local.set({ [STORAGE_KEY_STYLE]: styleSelect.value });
});

// --- Summarize button ---
summarizeBtn.addEventListener("click", async () => {
  const webhookUrl = webhookInput.value.trim();
  if (!webhookUrl) {
    setStatus("Please enter your n8n webhook URL.", "err");
    return;
  }

  const videoId = summarizeBtn.dataset.videoId;
  const title   = summarizeBtn.dataset.title;
  const channel = summarizeBtn.dataset.channel;
  const style   = styleSelect.value;

  // Save prefs
  browser.storage.local.set({
    [STORAGE_KEY_WEBHOOK]: webhookUrl,
    [STORAGE_KEY_STYLE]:   style,
  });

  summarizeBtn.disabled = true;
  resultEl.style.display = "none";
  resultEl.textContent   = "";
  setStatus("⏳ Sending to n8n…", "info");

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoId,
        url:     `https://www.youtube.com/watch?v=${videoId}`,
        title,
        channel,
        style,
      }),
    });

    const responseText = await res.text();
    let data = null;

    if (responseText.trim()) {
      try {
        data = JSON.parse(responseText);
      } catch (_) {
        data = { summary: responseText };
      }
    }

    if (!res.ok || data.error) {
      const details = data?.error || responseText.trim().slice(0, 200);
      throw new Error(details ? `${details}` : `HTTP ${res.status}`);
    }

    const summary = data?.summary || responseText || JSON.stringify(data, null, 2);
    resultEl.textContent   = summary;
    resultEl.style.display = "block";
    setStatus("✅ Summary received!", "ok");

  } catch (err) {
    const message = err?.message || String(err);
    const hint = message.includes("Failed to fetch") || message.includes("NetworkError")
      ? " Check n8n host permissions and CORS on the webhook response."
      : "";
    setStatus(`❌ Error: ${message}${hint}`, "err");
  } finally {
    summarizeBtn.disabled = false;
  }
});

// --- Run ---
init();
