const btn = document.createElement("button");
btn.style.cssText =
  "position:fixed;right:12px;bottom:82px;z-index:99999;background:#a4123f;color:#fff;padding:11px 15px;border:1px solid rgba(255,255,255,0.25);border-radius:12px;font:700 12px sans-serif;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,0.3)";

function sendToApp(payload, count, at) {
  window.postMessage(
    {
      source: "amrita-sync-extension",
      payload,
      count,
      syncedAt: at || Date.now(),
    },
    window.location.origin
  );
}

async function refresh() {
  const { months = {}, at } = await chrome.storage.local.get(["months", "at"]);
  const all = Object.values(months).flatMap(Object.entries);
  if (!all.length) {
    btn.remove();
    return;
  }
  const payload = "AMR1 " + all.map(([k, v]) => `${k}=${v}`).join(" ");
  // Automatically notify the web app whenever new portal data is available
  sendToApp(payload, all.length, at);

  btn.textContent = `Sync ${all.length} portal classes (${new Date(at).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  })})`;
  btn.onclick = () => {
    sendToApp(payload, all.length, at);
    const box = document.querySelector('textarea[placeholder^="AMR1"]');
    if (box) {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(box, payload);
      box.dispatchEvent(new Event("input", { bubbles: true }));
      const details = box.closest("details");
      if (details) details.open = true;
      setTimeout(() => {
        const fillBtn = details
          ? [...details.querySelectorAll("button")].find(
              (b) => b.textContent?.trim() === "Import & Fill" || b.textContent?.trim() === "Fill grid"
            )
          : null;
        fillBtn?.click();
      }, 200);
    }
  };
  if (!btn.isConnected) document.body.appendChild(btn);
}

chrome.storage.onChanged.addListener(refresh);
refresh();
