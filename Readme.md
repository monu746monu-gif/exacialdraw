# Excalidraw AI — Chrome Extension

> AI-powered diagram, sticker, wireframe, and system design generator for [excalidraw.com](https://excalidraw.com).

---

## ✦ What it does

Type natural language into the floating chat panel. The AI generates structured Excalidraw elements and places them directly onto your canvas.

| Input | Output |
|---|---|
| `cup sticker` | Cup drawn with ellipse + rectangle shapes |
| `login page UI` | Wireframe with nav, form, and button sections |
| `system design for Uber` | Service boxes with arrows and database layers |
| `user signup flowchart` | Diamond decisions + rectangle steps + arrows |
| `book sticker` | Book drawn from rectangles and spine lines |

---

## 🚀 Installation

### Step 1 — Load unpacked extension

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder (`excalidraw-ai-extension/`)

### Step 2 — Add your Anthropic API key

1. Click the extension icon in the Chrome toolbar
2. Paste your `sk-ant-…` key from [console.anthropic.com/api-keys](https://console.anthropic.com/api-keys)
3. Click **Save**

### Step 3 — Use it

1. Go to [excalidraw.com](https://excalidraw.com)
2. The AI panel appears bottom-right
3. Type what you want, press **Enter**
4. Elements appear on your canvas ✓

---

## 🎨 Supported Modes

### Sticker
Simple shape compositions (no real images). Great for illustrations, icons, and visual notes.

```
cup sticker
phone sticker
car sticker
house sticker
laptop sticker
```

### Flowchart
Process diagrams with decision diamonds and flow arrows.

```
user login flowchart
order processing flowchart
CI/CD pipeline flowchart
```

### UI Wireframe
Web/app layout wireframes with labeled sections.

```
login page UI
dashboard with sidebar and charts
e-commerce product page UI
```

### System Design
Architecture diagrams with services, databases, and connection arrows.

```
system design for Uber
Twitter architecture
microservices for an e-commerce backend
```

---

## 🔧 File Structure

```
excalidraw-ai-extension/
├── manifest.json      — Extension manifest (MV3)
├── content.js         — Panel UI + Claude API calls + element conversion
├── inject.js          — Page-context script (accesses window.excalidrawAPI)
├── popup.html         — Extension popup (settings)
├── popup.js           — Popup logic
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
└── README.md
```

---

## ⚙️ Architecture

```
User types in panel
        ↓
  content.js (extension world)
  Calls api.anthropic.com/v1/messages
        ↓
  Claude returns JSON:
  { type, title, elements: [...] }
        ↓
  convertElements()
  Maps simple format → Excalidraw native format
        ↓
  window.postMessage({ type: 'ADD_ELEMENTS', elements })
        ↓
  inject.js (page world)
  window.excalidrawAPI.updateScene({ elements: [...existing, ...new] })
        ↓
  Elements appear on canvas ✓
```

---

## 🧩 Element JSON format (AI output)

```json
{
  "type": "sticker",
  "title": "Coffee Cup",
  "elements": [
    {
      "type": "rectangle",
      "x": 130, "y": 160,
      "width": 80, "height": 100,
      "strokeColor": "#5d3a1a",
      "backgroundColor": "#f7c948",
      "fillStyle": "solid",
      "roughness": 1,
      "groupId": "cup"
    },
    {
      "type": "ellipse",
      "x": 120, "y": 150,
      "width": 100, "height": 24,
      "strokeColor": "#5d3a1a",
      "backgroundColor": "#e8b830",
      "fillStyle": "solid",
      "roughness": 1,
      "groupId": "cup"
    }
  ]
}
```

---

## 🔑 Privacy

- Your API key is stored only in `chrome.storage.sync` (local to your Chrome profile)
- No data is sent anywhere except `api.anthropic.com`
- The extension has no backend

---

## 📝 Notes

- **Model used:** `claude-haiku-4-5-20251001` (fast, cheap, great at JSON)
- **Icons needed:** Add 16×16, 48×48, and 128×128 PNG icons to the `icons/` folder
- **Scroll to content:** After generating, the canvas scrolls to show new elements
- If elements don't appear, check that `window.excalidrawAPI` is available (it should be on excalidraw.com after the app loads)