// popup.js — Excalidraw AI Extension popup

const keyInput = document.getElementById('key-input');
const saveBtn  = document.getElementById('save-btn');
const statusEl = document.getElementById('status');
const openBtn  = document.getElementById('open-btn');

// Load saved key
chrome.storage.sync.get(['eai_apiKey'], (result) => {
  if (result.eai_apiKey) {
    keyInput.value = result.eai_apiKey;
  }
});

// Save key
saveBtn.addEventListener('click', () => {
  const key = keyInput.value.trim();

  if (!key) {
    showStatus('Please enter an API key.', 'err');
    return;
  }
  if (!key.startsWith('sk-ant-')) {
    showStatus('Key should start with sk-ant-…', 'err');
    return;
  }

  chrome.storage.sync.set({ eai_apiKey: key }, () => {
    showStatus('✓ Key saved successfully!', 'ok');
  });
});

// Open Excalidraw
openBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: 'https://excalidraw.com' });
  window.close();
});

function showStatus(message, type) {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
  setTimeout(() => {
    statusEl.className = 'status';
  }, 3000);
}