/**
 * content.js — Excalidraw AI Extension
 * Injects a floating AI chat panel into excalidraw.com.
 * Sends user prompts to Claude, receives JSON, converts it to
 * Excalidraw-native elements, and adds them to the canvas.
 */
(function () {
    'use strict';
  
    // ─────────────────────────────────────────────
    // CONSTANTS
    // ─────────────────────────────────────────────
    const SOURCE_EXT = 'excalidraw-ai-ext';
    const SOURCE_INJ = 'excalidraw-ai-inject';
    const MODEL = 'claude-haiku-4-5-20251001'; // fast & cheap for JSON tasks
  
    const SYSTEM_PROMPT = `You are an AI that converts natural language into Excalidraw JSON diagrams.
  
  Classify user input into one of: sticker, flowchart, ui, system.
  
  Return ONLY valid JSON. No explanation. No markdown fences. No extra text whatsoever.
  
  Output schema:
  {
    "type": "sticker | flowchart | ui | system",
    "title": "short descriptive title",
    "elements": [
      {
        "type": "rectangle | ellipse | circle | diamond | line | text | arrow",
        "x": number,
        "y": number,
        "width": number,
        "height": number,
        "text": "string (for text elements or labels)",
        "strokeColor": "#rrggbb",
        "backgroundColor": "#rrggbb or transparent",
        "fillStyle": "solid | hachure | cross-hatch",
        "roughness": 0,
        "fontSize": number,
        "groupId": "group-name (optional, groups shapes together)",
        "points": [[x1,y1],[x2,y2]] // ONLY for arrow/line types
      }
    ],
    "notes": "optional designer note"
  }
  
  ━━━ STICKER MODE ━━━
  Use simple shape compositions. NO real images.
  Examples:
    cup    → ellipse (rim) + rectangle (body) + small ellipse (base) + rectangle (handle on right side)
    book   → rectangle (cover, tall) + rectangle (spine, thin left strip) + multiple thin rectangles (page lines)
    phone  → rounded rectangle (body) + rectangle (screen) + small ellipse (home button bottom-center)
    car    → rectangle (body) + smaller rectangle (roof) + 2 ellipses (wheels)
    laptop → rectangle (base, wide) + rectangle (screen, taller) + thin line (hinge at bottom of screen)
    tree   → triangle or ellipse (foliage) + thin rectangle (trunk)
    house  → rectangle (walls) + diamond or use 2 lines (roof) + small rectangle (door)
    star   → use multiple thin diamond shapes arranged radially, or a single ellipse as simplified star
    sun    → ellipse (center) + multiple short lines radiating outward
    heart  → 2 ellipses (upper bumps) + rotated rectangle (lower point), group all
    
  Sticker coordinates: center around x:150, y:150. Keep elements in 80–300 range.
  Sticker colors: warm, fun, saturated. Examples: #f7c948, #f76c5e, #7ec8e3, #aed581, #ff8a65, #ba68c8
  
  ━━━ FLOWCHART MODE ━━━
  - Rectangle = process step
  - Diamond = decision (use "diamond" type)
  - Arrow = flow direction (include points: [[0,0],[0,80]])
  - Text inside rectangles via "text" field
  - Top-to-bottom: space nodes ~90px apart vertically
  - Start at y:100, x:250 (centered)
  - Use #4a90d9 fill, #ffffff stroke, white text for nodes
  - Arrows: strokeColor #555555
  
  ━━━ UI WIREFRAME MODE ━━━
  - Navigation bar: full-width rectangle top, height 50, light gray
  - Sidebar: tall rectangle left, width 200
  - Content area: large rectangle, fills remaining space
  - Cards: smaller rectangles arranged in a grid
  - Use text labels inside every section
  - Colors: #f5f5f5 fill, #cccccc stroke, #333333 text
  - Range: x: 50–900, y: 50–700
  
  ━━━ SYSTEM DESIGN MODE ━━━
  - Services: rectangles with service names
  - Databases: rectangle + ellipse stacked (cylinder effect)
  - Load balancer: diamond or rectangle
  - Arrows between services with labels
  - Group related services with a large background rectangle (low opacity via fillStyle "hachure")
  - Colors: #a8d8ea (services), #f4a261 (databases), #95e1d3 (cache), #f38181 (queues)
  - Arrows: #555555 stroke with arrowhead
  
  ━━━ COORDINATE RULES ━━━
  - Keep all x and y in 50–900 range
  - Width: 80–300 for boxes, 1–50 for lines
  - Height: 30–100 for boxes, 1–50 for lines
  - Never overlap elements (plan spacing carefully)
  - roughness: 0 for UI/system, 1 for stickers/flowcharts
  
  Output ONLY the JSON object. Nothing else.`;
  
    // ─────────────────────────────────────────────
    // INJECT PAGE-CONTEXT SCRIPT
    // ─────────────────────────────────────────────
    function injectPageScript() {
      if (document.getElementById('_eai_injected')) return;
      const el = document.createElement('div');
      el.id = '_eai_injected';
      document.body.appendChild(el);
  
      const script = document.createElement('script');
      script.src = chrome.runtime.getURL('inject.js');
      script.onload = () => script.remove();
      (document.head || document.documentElement).appendChild(script);
    }
  
    // ─────────────────────────────────────────────
    // ELEMENT CONVERSION  (AI JSON → Excalidraw)
    // ─────────────────────────────────────────────
    function uid() {
      return `eai-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    }
  
    function rng(max = 2147483647) {
      return Math.floor(Math.random() * max);
    }
  
    function makeBase(el) {
      return {
        id: uid(),
        x: el.x ?? 100,
        y: el.y ?? 100,
        width: el.width ?? 100,
        height: el.height ?? 80,
        angle: el.angle ?? 0,
        strokeColor: el.strokeColor ?? '#1e1e2e',
        backgroundColor: el.backgroundColor ?? 'transparent',
        fillStyle: el.fillStyle ?? 'solid',
        strokeWidth: el.strokeWidth ?? 2,
        strokeStyle: 'solid',
        roughness: el.roughness ?? 1,
        opacity: el.opacity ?? 100,
        groupIds: el.groupId ? [el.groupId] : [],
        frameId: null,
        roundness: el.roundness ? { type: 3, value: 8 } : null,
        seed: rng(),
        version: 1,
        versionNonce: rng(),
        isDeleted: false,
        boundElements: [],
        updated: Date.now(),
        link: null,
        locked: false,
      };
    }
  
    function convertElements(aiElements) {
      if (!Array.isArray(aiElements)) return [];
  
      return aiElements.flatMap((el) => {
        const base = makeBase(el);
  
        switch (el.type) {
          case 'rectangle':
            return [{ ...base, type: 'rectangle' }];
  
          case 'circle':
          case 'ellipse':
            return [{ ...base, type: 'ellipse' }];
  
          case 'diamond':
            return [{ ...base, type: 'diamond' }];
  
          case 'text':
            return [{
              ...base,
              type: 'text',
              text: el.text ?? '',
              originalText: el.text ?? '',
              fontSize: el.fontSize ?? 15,
              fontFamily: 1, // Virgil
              textAlign: el.textAlign ?? 'center',
              verticalAlign: 'middle',
              containerId: null,
              lineHeight: 1.25,
              backgroundColor: 'transparent',
            }];
  
          case 'arrow':
            return [{
              ...base,
              type: 'arrow',
              points: el.points ?? [[0, 0], [el.width ?? 80, 0]],
              lastCommittedPoint: null,
              startBinding: null,
              endBinding: null,
              startArrowhead: el.startArrowhead ?? null,
              endArrowhead: el.endArrowhead ?? 'arrow',
            }];
  
          case 'line':
            return [{
              ...base,
              type: 'line',
              points: el.points ?? [[0, 0], [el.width ?? 80, 0]],
              lastCommittedPoint: null,
              startBinding: null,
              endBinding: null,
              startArrowhead: null,
              endArrowhead: null,
            }];
  
          default:
            return [{ ...base, type: 'rectangle' }];
        }
      });
    }
  
    // ─────────────────────────────────────────────
    // CLAUDE API
    // ─────────────────────────────────────────────
    async function callClaude(apiKey, userMessage) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 2048,
          system: SYSTEM_PROMPT,
          messages: [{ role: 'user', content: userMessage }],
        }),
      });
  
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error?.message ?? `HTTP ${res.status}`);
      }
  
      const data = await res.json();
      const raw = data.content?.find(b => b.type === 'text')?.text ?? '';
  
      // Strip any accidental markdown fences
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
      return JSON.parse(cleaned);
    }
  
    // ─────────────────────────────────────────────
    // STORAGE
    // ─────────────────────────────────────────────
    function getApiKey() {
      return new Promise(resolve =>
        chrome.storage.sync.get(['eai_apiKey'], r => resolve(r.eai_apiKey ?? ''))
      );
    }
  
    function saveApiKey(key) {
      return new Promise(resolve =>
        chrome.storage.sync.set({ eai_apiKey: key }, resolve)
      );
    }
  
    // ─────────────────────────────────────────────
    // HTML TEMPLATE
    // ─────────────────────────────────────────────
    const PANEL_HTML = `
  <div class="eai-header" id="eai-header">
    <div class="eai-header-left">
      <svg class="eai-logo-svg" width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M2 17L12 22L22 17" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M2 12L12 17L22 12" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>
      <span class="eai-title">Excalidraw AI</span>
      <span class="eai-badge">BETA</span>
    </div>
    <div class="eai-header-right">
      <button class="eai-icon-btn" id="eai-clear-btn" title="Clear conversation">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
        </svg>
      </button>
      <button class="eai-icon-btn" id="eai-settings-btn" title="API Key Settings">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
        </svg>
      </button>
      <button class="eai-icon-btn" id="eai-minimize-btn" title="Minimize">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" id="eai-chevron">
          <polyline points="18 15 12 9 6 15"/>
        </svg>
      </button>
    </div>
  </div>
  
  <div id="eai-body">
    <!-- MESSAGES VIEW -->
    <div class="eai-messages" id="eai-messages">
      <div class="eai-welcome" id="eai-welcome">
        <div class="eai-welcome-star">✦</div>
        <p class="eai-welcome-text">Describe what to draw — I'll generate it on your canvas.</p>
        <div class="eai-chips">
          <button class="eai-chip" data-text="cup sticker">☕ cup sticker</button>
          <button class="eai-chip" data-text="login page UI wireframe">🖥 login page UI</button>
          <button class="eai-chip" data-text="system design for Uber">🏗 Uber system design</button>
          <button class="eai-chip" data-text="user signup flowchart">📊 signup flowchart</button>
          <button class="eai-chip" data-text="book sticker">📚 book sticker</button>
          <button class="eai-chip" data-text="dashboard with sidebar and charts wireframe">📱 dashboard UI</button>
        </div>
      </div>
    </div>
  
    <!-- SETTINGS VIEW -->
    <div class="eai-settings-view" id="eai-settings-view">
      <div class="eai-settings-content">
        <p class="eai-settings-label">Anthropic API Key</p>
        <input type="password" id="eai-key-input" class="eai-key-input" placeholder="sk-ant-api03-…" autocomplete="off" spellcheck="false"/>
        <button class="eai-save-btn" id="eai-save-btn">Save Key</button>
        <p class="eai-settings-hint">
          Stored locally in Chrome sync storage.<br/>
          <a href="https://console.anthropic.com/api-keys" target="_blank" rel="noopener">Get a key at console.anthropic.com →</a>
        </p>
      </div>
    </div>
  
    <!-- INPUT BAR -->
    <div class="eai-input-bar" id="eai-input-bar">
      <div class="eai-input-wrap" id="eai-input-wrap">
        <textarea
          id="eai-textarea"
          class="eai-textarea"
          placeholder="cup sticker · login UI · Uber system design…"
          rows="1"
          spellcheck="false"
        ></textarea>
        <button class="eai-send-btn" id="eai-send-btn" title="Send (Enter)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="22" y1="2" x2="11" y2="13"/>
            <polygon points="22 2 15 22 11 13 2 9 22 2" fill="currentColor" stroke="none"/>
          </svg>
        </button>
      </div>
      <div class="eai-input-hint">Enter to send · Shift+Enter for newline</div>
    </div>
  </div>
  `;
  
    // ─────────────────────────────────────────────
    // CSS STYLES
    // ─────────────────────────────────────────────
    const STYLES = `
      #eai-panel {
        position: fixed;
        bottom: 24px;
        right: 24px;
        width: 370px;
        background: #0b0b12;
        border: 1px solid rgba(124,106,247,0.28);
        border-radius: 18px;
        box-shadow:
          0 0 0 1px rgba(124,106,247,0.07),
          0 28px 56px rgba(0,0,0,0.7),
          0 0 60px rgba(124,106,247,0.06);
        font-family: 'SF Mono','Fira Code','Cascadia Code','Consolas','Courier New',monospace;
        font-size: 13px;
        z-index: 2147483647;
        color: #dcdcf0;
        overflow: hidden;
        user-select: none;
        transition: box-shadow 0.2s ease;
      }
  
      #eai-panel.eai-minimized #eai-body { display: none; }
      #eai-panel.eai-minimized { border-radius: 14px; }
  
      /* ── Header ── */
      .eai-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 11px 14px;
        background: linear-gradient(135deg, rgba(124,106,247,0.1) 0%, rgba(124,106,247,0.03) 100%);
        border-bottom: 1px solid rgba(124,106,247,0.14);
        cursor: grab;
      }
      .eai-header:active { cursor: grabbing; }
      .eai-header-left { display:flex; align-items:center; gap:8px; }
      .eai-logo-svg { flex-shrink:0; }
      .eai-title { font-weight:700; font-size:13px; letter-spacing:0.04em; color:#e4e4f8; }
      .eai-badge {
        background: rgba(124,106,247,0.18);
        color: #a89af7;
        font-size: 9px; font-weight:700;
        padding: 2px 7px;
        border-radius: 5px;
        letter-spacing: 0.1em;
        border: 1px solid rgba(124,106,247,0.28);
      }
      .eai-header-right { display:flex; align-items:center; gap:2px; }
      .eai-icon-btn {
        background: none; border: none;
        color: #7070a0; cursor: pointer;
        padding: 6px; border-radius: 7px;
        display: flex; align-items:center; justify-content:center;
        transition: background 0.12s, color 0.12s;
      }
      .eai-icon-btn:hover { background: rgba(124,106,247,0.15); color: #b0a4f8; }
  
      /* ── Body ── */
      #eai-body { display:flex; flex-direction:column; height:430px; }
  
      /* ── Messages ── */
      .eai-messages {
        flex:1; overflow-y:auto;
        padding: 14px 14px 8px;
        display: flex; flex-direction: column; gap: 10px;
        scrollbar-width: thin;
        scrollbar-color: rgba(124,106,247,0.25) transparent;
      }
      .eai-messages::-webkit-scrollbar { width: 3px; }
      .eai-messages::-webkit-scrollbar-thumb { background: rgba(124,106,247,0.25); border-radius:2px; }
  
      /* ── Welcome ── */
      .eai-welcome { display:flex; flex-direction:column; align-items:center; gap:10px; padding:18px 8px; text-align:center; }
      .eai-welcome-star {
        font-size: 26px; color: #7c6af7;
        animation: eai-pulse 2.4s ease-in-out infinite;
      }
      @keyframes eai-pulse {
        0%,100% { opacity:1; transform:scale(1) rotate(0deg); }
        50% { opacity:0.65; transform:scale(0.9) rotate(20deg); }
      }
      .eai-welcome-text { color:#7070a0; font-size:12px; line-height:1.65; margin:0; max-width:260px; }
      .eai-chips { display:flex; flex-wrap:wrap; gap:6px; justify-content:center; margin-top:2px; }
      .eai-chip {
        background: rgba(124,106,247,0.08);
        border: 1px solid rgba(124,106,247,0.2);
        color: #a090e8; font-family:inherit; font-size:11px;
        padding: 5px 11px; border-radius: 20px; cursor: pointer;
        transition: all 0.14s; white-space:nowrap;
      }
      .eai-chip:hover {
        background: rgba(124,106,247,0.2);
        border-color: rgba(124,106,247,0.4);
        color: #c8bcff; transform: translateY(-1px);
      }
  
      /* ── Chat Messages ── */
      .eai-msg { display:flex; flex-direction:column; gap:3px; animation: eai-in 0.18s ease-out; }
      @keyframes eai-in { from { opacity:0; transform:translateY(5px); } to { opacity:1; transform:none; } }
      .eai-msg-label { font-size:10px; color:#44445a; letter-spacing:0.06em; padding:0 3px; }
  
      .eai-msg-user { align-items:flex-end; }
      .eai-msg-user .eai-bubble {
        background: rgba(124,106,247,0.18);
        border: 1px solid rgba(124,106,247,0.28);
        color: #cfc8ff;
        border-radius: 12px 12px 3px 12px;
        max-width: 88%;
      }
  
      .eai-msg-ai { align-items:flex-start; }
      .eai-msg-ai .eai-bubble {
        background: rgba(255,255,255,0.035);
        border: 1px solid rgba(255,255,255,0.07);
        border-left: 2px solid #7c6af7;
        color: #c0c0dc;
        border-radius: 3px 12px 12px 12px;
        max-width: 92%;
      }
  
      .eai-bubble { padding: 9px 13px; font-size:12.5px; line-height:1.6; word-break:break-word; user-select:text; }
  
      .eai-tag {
        display:inline-flex; align-items:center; gap:5px;
        font-size:10.5px; padding: 3px 9px; border-radius:20px;
        font-weight:600; letter-spacing:0.05em; text-transform:uppercase;
      }
      .eai-tag-type {
        background: rgba(124,106,247,0.12);
        border: 1px solid rgba(124,106,247,0.22);
        color: #a090e8;
      }
      .eai-tag-ok {
        background: rgba(80,200,120,0.1);
        border: 1px solid rgba(80,200,120,0.22);
        color: #7dd69e;
      }
      .eai-tag-err {
        background: rgba(247,100,90,0.1);
        border: 1px solid rgba(247,100,90,0.22);
        color: #f29090;
      }
  
      /* ── Thinking/Loading ── */
      .eai-thinking {
        display:flex; align-items:center; gap:8px;
        color: #7070a0; font-size:12px; padding:4px 2px;
      }
      .eai-dots { display:flex; gap:4px; }
      .eai-dot {
        width:6px; height:6px; border-radius:50%;
        background: #7c6af7;
        animation: eai-bounce 1.2s ease-in-out infinite;
      }
      .eai-dot:nth-child(2) { animation-delay:0.2s; }
      .eai-dot:nth-child(3) { animation-delay:0.4s; }
      @keyframes eai-bounce {
        0%,80%,100% { transform:scale(1); opacity:0.5; }
        40% { transform:scale(1.3); opacity:1; }
      }
  
      /* ── Settings ── */
      .eai-settings-view {
        flex:1; display:none; flex-direction:column;
        overflow-y:auto; padding:18px;
      }
      .eai-settings-view.eai-active { display:flex; }
      .eai-settings-content { display:flex; flex-direction:column; gap:10px; }
      .eai-settings-label { font-size:10.5px; color:#7070a0; text-transform:uppercase; letter-spacing:0.08em; font-weight:700; margin:0; }
      .eai-key-input {
        background: rgba(255,255,255,0.06);
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: 9px; color: #dcdcf0;
        font-family: inherit; font-size:12px;
        padding: 9px 13px; outline: none;
        transition: border-color 0.14s, box-shadow 0.14s;
        user-select:text;
      }
      .eai-key-input:focus {
        border-color: rgba(124,106,247,0.5);
        box-shadow: 0 0 0 3px rgba(124,106,247,0.1);
      }
      .eai-save-btn {
        background: linear-gradient(135deg,#7c6af7,#9d8cf7);
        border:none; border-radius:9px; color:#fff;
        font-family:inherit; font-size:12.5px; font-weight:700;
        padding: 9px; cursor:pointer; letter-spacing:0.03em;
        transition: all 0.15s;
      }
      .eai-save-btn:hover {
        background: linear-gradient(135deg,#9d8cf7,#b5a8f8);
        transform:translateY(-1px);
        box-shadow:0 5px 16px rgba(124,106,247,0.35);
      }
      .eai-settings-hint { font-size:11px; color:#505068; line-height:1.6; margin:0; }
      .eai-settings-hint a { color:#7c6af7; text-decoration:none; }
      .eai-settings-hint a:hover { text-decoration:underline; }
  
      /* ── Input Bar ── */
      .eai-input-bar { padding:10px 12px 12px; border-top:1px solid rgba(255,255,255,0.05); }
      .eai-input-wrap {
        display:flex; align-items:flex-end; gap:8px;
        background: rgba(255,255,255,0.05);
        border: 1px solid rgba(255,255,255,0.09);
        border-radius: 13px; padding: 8px 10px;
        transition: border-color 0.15s, box-shadow 0.15s;
      }
      .eai-input-wrap:focus-within {
        border-color: rgba(124,106,247,0.38);
        box-shadow: 0 0 0 3px rgba(124,106,247,0.08);
      }
      .eai-textarea {
        flex:1; background:none; border:none; color:#dcdcf0;
        font-family:inherit; font-size:13px;
        outline:none; resize:none; max-height:90px;
        scrollbar-width:none; line-height:1.5;
        user-select:text;
      }
      .eai-textarea::placeholder { color:#404058; }
      .eai-send-btn {
        background: linear-gradient(135deg,#7c6af7,#9d8cf7);
        border:none; border-radius:9px; color:#fff; cursor:pointer;
        padding: 7px 10px; display:flex; align-items:center;
        flex-shrink:0; transition:all 0.14s; margin-bottom:1px;
      }
      .eai-send-btn:hover { transform:scale(1.08); box-shadow:0 4px 14px rgba(124,106,247,0.38); }
      .eai-send-btn:disabled { opacity:0.4; cursor:not-allowed; transform:none; }
      .eai-input-hint { font-size:10px; color:#33334a; text-align:center; margin-top:7px; letter-spacing:0.03em; }
    `;
  
    // ─────────────────────────────────────────────
    // PANEL CREATION
    // ─────────────────────────────────────────────
    function createPanel() {
      if (document.getElementById('eai-panel')) return;
  
      // Inject styles
      if (!document.getElementById('eai-styles')) {
        const styleEl = document.createElement('style');
        styleEl.id = 'eai-styles';
        styleEl.textContent = STYLES;
        document.head.appendChild(styleEl);
      }
  
      const panel = document.createElement('div');
      panel.id = 'eai-panel';
      panel.innerHTML = PANEL_HTML;
      document.body.appendChild(panel);
  
      wireUpPanel(panel);
      makeDraggable(panel);
    }
  
    // ─────────────────────────────────────────────
    // WIRE-UP LISTENERS
    // ─────────────────────────────────────────────
    function wireUpPanel(panel) {
      const messagesEl    = panel.querySelector('#eai-messages');
      const settingsView  = panel.querySelector('#eai-settings-view');
      const textarea      = panel.querySelector('#eai-textarea');
      const sendBtn       = panel.querySelector('#eai-send-btn');
      const keyInput      = panel.querySelector('#eai-key-input');
      const saveBtn       = panel.querySelector('#eai-save-btn');
      const minimizeBtn   = panel.querySelector('#eai-minimize-btn');
      const chevron       = panel.querySelector('#eai-chevron');
      const clearBtn      = panel.querySelector('#eai-clear-btn');
      const settingsBtn   = panel.querySelector('#eai-settings-btn');
  
      let isSettingsOpen = false;
  
      // Pre-fill saved key
      getApiKey().then(k => { if (k) keyInput.value = k; });
  
      // ── Minimize ──
      minimizeBtn.addEventListener('click', () => {
        panel.classList.toggle('eai-minimized');
        const minimized = panel.classList.contains('eai-minimized');
        chevron.setAttribute('points', minimized ? '6 9 12 15 18 9' : '18 15 12 9 6 15');
      });
  
      // ── Clear ──
      clearBtn.addEventListener('click', () => {
        messagesEl.innerHTML = '';
        resetWelcome(messagesEl);
      });
  
      // ── Settings toggle ──
      settingsBtn.addEventListener('click', () => {
        isSettingsOpen = !isSettingsOpen;
        if (isSettingsOpen) {
          settingsView.classList.add('eai-active');
          messagesEl.style.display = 'none';
        } else {
          settingsView.classList.remove('eai-active');
          messagesEl.style.display = '';
        }
      });
  
      // ── Save API key ──
      saveBtn.addEventListener('click', async () => {
        const key = keyInput.value.trim();
        await saveApiKey(key);
        saveBtn.textContent = '✓ Saved!';
        setTimeout(() => { saveBtn.textContent = 'Save Key'; }, 2000);
        isSettingsOpen = false;
        settingsView.classList.remove('eai-active');
        messagesEl.style.display = '';
      });
  
      // ── Textarea auto-resize ──
      textarea.addEventListener('input', () => {
        textarea.style.height = 'auto';
        textarea.style.height = Math.min(textarea.scrollHeight, 90) + 'px';
      });
  
      // ── Enter to send ──
      textarea.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handleSend();
        }
      });
      sendBtn.addEventListener('click', handleSend);
  
      // ── Chip examples ──
      bindChips(messagesEl, textarea);
  
      // ─────────────── SEND HANDLER ───────────────
      async function handleSend() {
        const text = textarea.value.trim();
        if (!text) return;
  
        const apiKey = await getApiKey();
        if (!apiKey) {
          appendAiMessage(messagesEl, null, '⚠ Please add your Anthropic API key in Settings (gear icon).', true);
          return;
        }
  
        // Remove welcome block if present
        const welcome = panel.querySelector('#eai-welcome');
        if (welcome) welcome.remove();
  
        textarea.value = '';
        textarea.style.height = 'auto';
        sendBtn.disabled = true;
  
        appendUserMessage(messagesEl, text);
        const thinkingEl = appendThinking(messagesEl);
  
        try {
          const result = await callClaude(apiKey, text);
  
          thinkingEl.remove();
  
          if (!result.elements || result.elements.length === 0) {
            throw new Error('No elements returned from AI.');
          }
  
          const excalidrawEls = convertElements(result.elements);
  
          // Send to page context → inject.js → excalidrawAPI
          window.postMessage({
            source: SOURCE_EXT,
            type: 'ADD_ELEMENTS',
            elements: excalidrawEls,
          }, '*');
  
          appendAiMessage(
            messagesEl,
            result.type,
            `Generated <strong>${excalidrawEls.length}</strong> elements for "<em>${escHtml(result.title ?? text)}</em>". Check your canvas!`,
            false,
            true
          );
  
        } catch (err) {
          thinkingEl.remove();
          appendAiMessage(messagesEl, null, `Error: ${escHtml(err.message)}`, true);
        }
  
        sendBtn.disabled = false;
      }
    }
  
    // ─────────────────────────────────────────────
    // MESSAGE BUILDERS
    // ─────────────────────────────────────────────
    function appendUserMessage(container, text) {
      const div = document.createElement('div');
      div.className = 'eai-msg eai-msg-user';
      div.innerHTML = `
        <div class="eai-msg-label">you</div>
        <div class="eai-bubble">${escHtml(text)}</div>
      `;
      container.appendChild(div);
      scrollBottom(container);
    }
  
    function appendAiMessage(container, type, htmlText, isError = false, isSuccess = false) {
      const div = document.createElement('div');
      div.className = 'eai-msg eai-msg-ai';
      div.innerHTML = `
        <div class="eai-msg-label">ai</div>
        ${type ? `<div class="eai-tag eai-tag-type">${escHtml(type)}</div>` : ''}
        <div class="eai-bubble">${htmlText}</div>
        ${isSuccess ? '<div class="eai-tag eai-tag-ok" style="margin-top:4px">✓ Added to canvas</div>' : ''}
        ${isError ? '<div class="eai-tag eai-tag-err" style="margin-top:4px">✗ Failed</div>' : ''}
      `;
      container.appendChild(div);
      scrollBottom(container);
    }
  
    function appendThinking(container) {
      const div = document.createElement('div');
      div.className = 'eai-msg eai-msg-ai';
      div.innerHTML = `
        <div class="eai-msg-label">ai</div>
        <div class="eai-thinking">
          <div class="eai-dots">
            <div class="eai-dot"></div>
            <div class="eai-dot"></div>
            <div class="eai-dot"></div>
          </div>
          Generating…
        </div>
      `;
      container.appendChild(div);
      scrollBottom(container);
      return div;
    }
  
    function resetWelcome(container) {
      container.innerHTML = '';
      const welcome = document.createElement('div');
      welcome.id = 'eai-welcome';
      welcome.className = 'eai-welcome';
      welcome.innerHTML = `
        <div class="eai-welcome-star">✦</div>
        <p class="eai-welcome-text">Describe what to draw — I'll generate it on your canvas.</p>
        <div class="eai-chips">
          <button class="eai-chip" data-text="cup sticker">☕ cup sticker</button>
          <button class="eai-chip" data-text="login page UI wireframe">🖥 login page UI</button>
          <button class="eai-chip" data-text="system design for Uber">🏗 Uber system design</button>
          <button class="eai-chip" data-text="user signup flowchart">📊 signup flowchart</button>
          <button class="eai-chip" data-text="book sticker">📚 book sticker</button>
          <button class="eai-chip" data-text="dashboard with sidebar and charts wireframe">📱 dashboard UI</button>
        </div>
      `;
      container.appendChild(welcome);
      bindChips(container, document.querySelector('#eai-textarea'));
    }
  
    function bindChips(container, textarea) {
      container.querySelectorAll('.eai-chip').forEach(btn => {
        btn.addEventListener('click', () => {
          if (textarea) {
            textarea.value = btn.dataset.text;
            textarea.focus();
          }
        });
      });
    }
  
    // ─────────────────────────────────────────────
    // DRAGGABLE
    // ─────────────────────────────────────────────
    function makeDraggable(panel) {
      const handle = panel.querySelector('.eai-header');
      let dragging = false, ox, oy, startX, startY;
  
      handle.addEventListener('mousedown', (e) => {
        if (e.target.closest('.eai-icon-btn')) return;
        dragging = true;
        const rect = panel.getBoundingClientRect();
        ox = rect.left; oy = rect.top;
        startX = e.clientX; startY = e.clientY;
        panel.style.right = 'auto'; panel.style.bottom = 'auto';
        panel.style.left = ox + 'px'; panel.style.top = oy + 'px';
        document.body.style.userSelect = 'none';
      });
  
      document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        panel.style.left = (ox + e.clientX - startX) + 'px';
        panel.style.top  = (oy + e.clientY - startY) + 'px';
      });
  
      document.addEventListener('mouseup', () => {
        dragging = false;
        document.body.style.userSelect = '';
      });
    }
  
    // ─────────────────────────────────────────────
    // UTILS
    // ─────────────────────────────────────────────
    function escHtml(str) {
      return String(str ?? '')
        .replace(/&/g,'&amp;').replace(/</g,'&lt;')
        .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }
  
    function scrollBottom(el) { el.scrollTop = el.scrollHeight; }
  
    // ─────────────────────────────────────────────
    // LISTEN FOR INJECT RESPONSES (optional logging)
    // ─────────────────────────────────────────────
    window.addEventListener('message', (event) => {
      if (event.source !== window || !event.data) return;
      if (event.data.source !== SOURCE_INJ) return;
  
      if (event.data.type === 'ADD_ERROR') {
        console.warn('[Excalidraw AI] Canvas insert error:', event.data.message);
      }
    });
  
    // ─────────────────────────────────────────────
    // BOOT
    // ─────────────────────────────────────────────
    function boot() {
      injectPageScript();
      createPanel();
    }
  
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  
  })();/**
  * content.js — Excalidraw AI Extension
  * Injects a floating AI chat panel into excalidraw.com.
  * Sends user prompts to Claude, receives JSON, converts it to
  * Excalidraw-native elements, and adds them to the canvas.
  */
 (function () {
   'use strict';
 
   // ─────────────────────────────────────────────
   // CONSTANTS
   // ─────────────────────────────────────────────
   const SOURCE_EXT = 'excalidraw-ai-ext';
   const SOURCE_INJ = 'excalidraw-ai-inject';
   const MODEL = 'claude-haiku-4-5-20251001'; // fast & cheap for JSON tasks
 
   const SYSTEM_PROMPT = `You are an AI that converts natural language into Excalidraw JSON diagrams.
 
 Classify user input into one of: sticker, flowchart, ui, system.
 
 Return ONLY valid JSON. No explanation. No markdown fences. No extra text whatsoever.
 
 Output schema:
 {
   "type": "sticker | flowchart | ui | system",
   "title": "short descriptive title",
   "elements": [
     {
       "type": "rectangle | ellipse | circle | diamond | line | text | arrow",
       "x": number,
       "y": number,
       "width": number,
       "height": number,
       "text": "string (for text elements or labels)",
       "strokeColor": "#rrggbb",
       "backgroundColor": "#rrggbb or transparent",
       "fillStyle": "solid | hachure | cross-hatch",
       "roughness": 0,
       "fontSize": number,
       "groupId": "group-name (optional, groups shapes together)",
       "points": [[x1,y1],[x2,y2]] // ONLY for arrow/line types
     }
   ],
   "notes": "optional designer note"
 }
 
 ━━━ STICKER MODE ━━━
 Use simple shape compositions. NO real images.
 Examples:
   cup    → ellipse (rim) + rectangle (body) + small ellipse (base) + rectangle (handle on right side)
   book   → rectangle (cover, tall) + rectangle (spine, thin left strip) + multiple thin rectangles (page lines)
   phone  → rounded rectangle (body) + rectangle (screen) + small ellipse (home button bottom-center)
   car    → rectangle (body) + smaller rectangle (roof) + 2 ellipses (wheels)
   laptop → rectangle (base, wide) + rectangle (screen, taller) + thin line (hinge at bottom of screen)
   tree   → triangle or ellipse (foliage) + thin rectangle (trunk)
   house  → rectangle (walls) + diamond or use 2 lines (roof) + small rectangle (door)
   star   → use multiple thin diamond shapes arranged radially, or a single ellipse as simplified star
   sun    → ellipse (center) + multiple short lines radiating outward
   heart  → 2 ellipses (upper bumps) + rotated rectangle (lower point), group all
   
 Sticker coordinates: center around x:150, y:150. Keep elements in 80–300 range.
 Sticker colors: warm, fun, saturated. Examples: #f7c948, #f76c5e, #7ec8e3, #aed581, #ff8a65, #ba68c8
 
 ━━━ FLOWCHART MODE ━━━
 - Rectangle = process step
 - Diamond = decision (use "diamond" type)
 - Arrow = flow direction (include points: [[0,0],[0,80]])
 - Text inside rectangles via "text" field
 - Top-to-bottom: space nodes ~90px apart vertically
 - Start at y:100, x:250 (centered)
 - Use #4a90d9 fill, #ffffff stroke, white text for nodes
 - Arrows: strokeColor #555555
 
 ━━━ UI WIREFRAME MODE ━━━
 - Navigation bar: full-width rectangle top, height 50, light gray
 - Sidebar: tall rectangle left, width 200
 - Content area: large rectangle, fills remaining space
 - Cards: smaller rectangles arranged in a grid
 - Use text labels inside every section
 - Colors: #f5f5f5 fill, #cccccc stroke, #333333 text
 - Range: x: 50–900, y: 50–700
 
 ━━━ SYSTEM DESIGN MODE ━━━
 - Services: rectangles with service names
 - Databases: rectangle + ellipse stacked (cylinder effect)
 - Load balancer: diamond or rectangle
 - Arrows between services with labels
 - Group related services with a large background rectangle (low opacity via fillStyle "hachure")
 - Colors: #a8d8ea (services), #f4a261 (databases), #95e1d3 (cache), #f38181 (queues)
 - Arrows: #555555 stroke with arrowhead
 
 ━━━ COORDINATE RULES ━━━
 - Keep all x and y in 50–900 range
 - Width: 80–300 for boxes, 1–50 for lines
 - Height: 30–100 for boxes, 1–50 for lines
 - Never overlap elements (plan spacing carefully)
 - roughness: 0 for UI/system, 1 for stickers/flowcharts
 
 Output ONLY the JSON object. Nothing else.`;
 
   // ─────────────────────────────────────────────
   // INJECT PAGE-CONTEXT SCRIPT
   // ─────────────────────────────────────────────
   function injectPageScript() {
     if (document.getElementById('_eai_injected')) return;
     const el = document.createElement('div');
     el.id = '_eai_injected';
     document.body.appendChild(el);
 
     const script = document.createElement('script');
     script.src = chrome.runtime.getURL('inject.js');
     script.onload = () => script.remove();
     (document.head || document.documentElement).appendChild(script);
   }
 
   // ─────────────────────────────────────────────
   // ELEMENT CONVERSION  (AI JSON → Excalidraw)
   // ─────────────────────────────────────────────
   function uid() {
     return `eai-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
   }
 
   function rng(max = 2147483647) {
     return Math.floor(Math.random() * max);
   }
 
   function makeBase(el) {
     return {
       id: uid(),
       x: el.x ?? 100,
       y: el.y ?? 100,
       width: el.width ?? 100,
       height: el.height ?? 80,
       angle: el.angle ?? 0,
       strokeColor: el.strokeColor ?? '#1e1e2e',
       backgroundColor: el.backgroundColor ?? 'transparent',
       fillStyle: el.fillStyle ?? 'solid',
       strokeWidth: el.strokeWidth ?? 2,
       strokeStyle: 'solid',
       roughness: el.roughness ?? 1,
       opacity: el.opacity ?? 100,
       groupIds: el.groupId ? [el.groupId] : [],
       frameId: null,
       roundness: el.roundness ? { type: 3, value: 8 } : null,
       seed: rng(),
       version: 1,
       versionNonce: rng(),
       isDeleted: false,
       boundElements: [],
       updated: Date.now(),
       link: null,
       locked: false,
     };
   }
 
   function convertElements(aiElements) {
     if (!Array.isArray(aiElements)) return [];
 
     return aiElements.flatMap((el) => {
       const base = makeBase(el);
 
       switch (el.type) {
         case 'rectangle':
           return [{ ...base, type: 'rectangle' }];
 
         case 'circle':
         case 'ellipse':
           return [{ ...base, type: 'ellipse' }];
 
         case 'diamond':
           return [{ ...base, type: 'diamond' }];
 
         case 'text':
           return [{
             ...base,
             type: 'text',
             text: el.text ?? '',
             originalText: el.text ?? '',
             fontSize: el.fontSize ?? 15,
             fontFamily: 1, // Virgil
             textAlign: el.textAlign ?? 'center',
             verticalAlign: 'middle',
             containerId: null,
             lineHeight: 1.25,
             backgroundColor: 'transparent',
           }];
 
         case 'arrow':
           return [{
             ...base,
             type: 'arrow',
             points: el.points ?? [[0, 0], [el.width ?? 80, 0]],
             lastCommittedPoint: null,
             startBinding: null,
             endBinding: null,
             startArrowhead: el.startArrowhead ?? null,
             endArrowhead: el.endArrowhead ?? 'arrow',
           }];
 
         case 'line':
           return [{
             ...base,
             type: 'line',
             points: el.points ?? [[0, 0], [el.width ?? 80, 0]],
             lastCommittedPoint: null,
             startBinding: null,
             endBinding: null,
             startArrowhead: null,
             endArrowhead: null,
           }];
 
         default:
           return [{ ...base, type: 'rectangle' }];
       }
     });
   }
 
   // ─────────────────────────────────────────────
   // CLAUDE API
   // ─────────────────────────────────────────────
   async function callClaude(apiKey, userMessage) {
     const res = await fetch('https://api.anthropic.com/v1/messages', {
       method: 'POST',
       headers: {
         'Content-Type': 'application/json',
         'x-api-key': apiKey,
         'anthropic-version': '2023-06-01',
         'anthropic-dangerous-direct-browser-access': 'true',
       },
       body: JSON.stringify({
         model: MODEL,
         max_tokens: 2048,
         system: SYSTEM_PROMPT,
         messages: [{ role: 'user', content: userMessage }],
       }),
     });
 
     if (!res.ok) {
       const errBody = await res.json().catch(() => ({}));
       throw new Error(errBody?.error?.message ?? `HTTP ${res.status}`);
     }
 
     const data = await res.json();
     const raw = data.content?.find(b => b.type === 'text')?.text ?? '';
 
     // Strip any accidental markdown fences
     const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
     return JSON.parse(cleaned);
   }
 
   // ─────────────────────────────────────────────
   // STORAGE
   // ─────────────────────────────────────────────
   function getApiKey() {
     return new Promise(resolve =>
       chrome.storage.sync.get(['eai_apiKey'], r => resolve(r.eai_apiKey ?? ''))
     );
   }
 
   function saveApiKey(key) {
     return new Promise(resolve =>
       chrome.storage.sync.set({ eai_apiKey: key }, resolve)
     );
   }
 
   // ─────────────────────────────────────────────
   // HTML TEMPLATE
   // ─────────────────────────────────────────────
   const PANEL_HTML = `
 <div class="eai-header" id="eai-header">
   <div class="eai-header-left">
     <svg class="eai-logo-svg" width="16" height="16" viewBox="0 0 24 24" fill="none">
       <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
       <path d="M2 17L12 22L22 17" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
       <path d="M2 12L12 17L22 12" stroke="#7c6af7" stroke-width="2.2" stroke-linejoin="round"/>
     </svg>
     <span class="eai-title">Excalidraw AI</span>
     <span class="eai-badge">BETA</span>
   </div>
   <div class="eai-header-right">
     <button class="eai-icon-btn" id="eai-clear-btn" title="Clear conversation">
       <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
         <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/>
       </svg>
     </button>
     <button class="eai-icon-btn" id="eai-settings-btn" title="API Key Settings">
       <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
         <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z"/>
       </svg>
     </button>
     <button class="eai-icon-btn" id="eai-minimize-btn" title="Minimize">
       <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" id="eai-chevron">
         <polyline points="18 15 12 9 6 15"/>
       </svg>
     </button>
   </div>
 </div>
 
 <div id="eai-body">
   <!-- MESSAGES VIEW -->
   <div class="eai-messages" id="eai-messages">
     <div class="eai-welcome" id="eai-welcome">
       <div class="eai-welcome-star">✦</div>
       <p class="eai-welcome-text">Describe what to draw — I'll generate it on your canvas.</p>
       <div class="eai-chips">
         <button class="eai-chip" data-text="cup sticker">☕ cup sticker</button>
         <button class="eai-chip" data-text="login page UI wireframe">🖥 login page UI</button>
         <button class="eai-chip" data-text="system design for Uber">🏗 Uber system design</button>
         <button class="eai-chip" data-text="user signup flowchart">📊 signup flowchart</button>
         <button class="eai-chip" data-text="book sticker">📚 book sticker</button>
         <button class="eai-chip" data-text="dashboard with sidebar and charts wireframe">📱 dashboard UI</button>
       </div>
     </div>
   </div>
 
   <!-- SETTINGS VIEW -->
   <div class="eai-settings-view" id="eai-settings-view">
     <div class="eai-settings-content">
       <p class="eai-settings-label">Anthropic API Key</p>
       <input type="password" id="eai-key-input" class="eai-key-input" placeholder="sk-ant-api03-…" autocomplete="off" spellcheck="false"/>
       <button class="eai-save-btn" id="eai-save-btn">Save Key</button>
       <p class="eai-settings-hint">
         Stored locally in Chrome sync storage.<br/>
         <a href="https://console.anthropic.com/api-keys" target="_blank" rel="noopener">Get a key at console.anthropic.com →</a>
       </p>
     </div>
   </div>
 
   <!-- INPUT BAR -->
   <div class="eai-input-bar" id="eai-input-bar">
     <div class="eai-input-wrap" id="eai-input-wrap">
       <textarea
         id="eai-textarea"
         class="eai-textarea"
         placeholder="cup sticker · login UI · Uber system design…"
         rows="1"
         spellcheck="false"
       ></textarea>
       <button class="eai-send-btn" id="eai-send-btn" title="Send (Enter)">
         <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
           <line x1="22" y1="2" x2="11" y2="13"/>
           <polygon points="22 2 15 22 11 13 2 9 22 2" fill="currentColor" stroke="none"/>
         </svg>
       </button>
     </div>
     <div class="eai-input-hint">Enter to send · Shift+Enter for newline</div>
   </div>
 </div>
 `;
 
   // ─────────────────────────────────────────────
   // CSS STYLES
   // ─────────────────────────────────────────────
   const STYLES = `
     #eai-panel {
       position: fixed;
       bottom: 24px;
       right: 24px;
       width: 370px;
       background: #0b0b12;
       border: 1px solid rgba(124,106,247,0.28);
       border-radius: 18px;
       box-shadow:
         0 0 0 1px rgba(124,106,247,0.07),
         0 28px 56px rgba(0,0,0,0.7),
         0 0 60px rgba(124,106,247,0.06);
       font-family: 'SF Mono','Fira Code','Cascadia Code','Consolas','Courier New',monospace;
       font-size: 13px;
       z-index: 2147483647;
       color: #dcdcf0;
       overflow: hidden;
       user-select: none;
       transition: box-shadow 0.2s ease;
     }
 
     #eai-panel.eai-minimized #eai-body { display: none; }
     #eai-panel.eai-minimized { border-radius: 14px; }
 
     /* ── Header ── */
     .eai-header {
       display: flex;
       align-items: center;
       justify-content: space-between;
       padding: 11px 14px;
       background: linear-gradient(135deg, rgba(124,106,247,0.1) 0%, rgba(124,106,247,0.03) 100%);
       border-bottom: 1px solid rgba(124,106,247,0.14);
       cursor: grab;
     }
     .eai-header:active { cursor: grabbing; }
     .eai-header-left { display:flex; align-items:center; gap:8px; }
     .eai-logo-svg { flex-shrink:0; }
     .eai-title { font-weight:700; font-size:13px; letter-spacing:0.04em; color:#e4e4f8; }
     .eai-badge {
       background: rgba(124,106,247,0.18);
       color: #a89af7;
       font-size: 9px; font-weight:700;
       padding: 2px 7px;
       border-radius: 5px;
       letter-spacing: 0.1em;
       border: 1px solid rgba(124,106,247,0.28);
     }
     .eai-header-right { display:flex; align-items:center; gap:2px; }
     .eai-icon-btn {
       background: none; border: none;
       color: #7070a0; cursor: pointer;
       padding: 6px; border-radius: 7px;
       display: flex; align-items:center; justify-content:center;
       transition: background 0.12s, color 0.12s;
     }
     .eai-icon-btn:hover { background: rgba(124,106,247,0.15); color: #b0a4f8; }
 
     /* ── Body ── */
     #eai-body { display:flex; flex-direction:column; height:430px; }
 
     /* ── Messages ── */
     .eai-messages {
       flex:1; overflow-y:auto;
       padding: 14px 14px 8px;
       display: flex; flex-direction: column; gap: 10px;
       scrollbar-width: thin;
       scrollbar-color: rgba(124,106,247,0.25) transparent;
     }
     .eai-messages::-webkit-scrollbar { width: 3px; }
     .eai-messages::-webkit-scrollbar-thumb { background: rgba(124,106,247,0.25); border-radius:2px; }
 
     /* ── Welcome ── */
     .eai-welcome { display:flex; flex-direction:column; align-items:center; gap:10px; padding:18px 8px; text-align:center; }
     .eai-welcome-star {
       font-size: 26px; color: #7c6af7;
       animation: eai-pulse 2.4s ease-in-out infinite;
     }
     @keyframes eai-pulse {
       0%,100% { opacity:1; transform:scale(1) rotate(0deg); }
       50% { opacity:0.65; transform:scale(0.9) rotate(20deg); }
     }
     .eai-welcome-text { color:#7070a0; font-size:12px; line-height:1.65; margin:0; max-width:260px; }
     .eai-chips { display:flex; flex-wrap:wrap; gap:6px; justify-content:center; margin-top:2px; }
     .eai-chip {
       background: rgba(124,106,247,0.08);
       border: 1px solid rgba(124,106,247,0.2);
       color: #a090e8; font-family:inherit; font-size:11px;
       padding: 5px 11px; border-radius: 20px; cursor: pointer;
       transition: all 0.14s; white-space:nowrap;
     }
     .eai-chip:hover {
       background: rgba(124,106,247,0.2);
       border-color: rgba(124,106,247,0.4);
       color: #c8bcff; transform: translateY(-1px);
     }
 
     /* ── Chat Messages ── */
     .eai-msg { display:flex; flex-direction:column; gap:3px; animation: eai-in 0.18s ease-out; }
     @keyframes eai-in { from { opacity:0; transform:translateY(5px); } to { opacity:1; transform:none; } }
     .eai-msg-label { font-size:10px; color:#44445a; letter-spacing:0.06em; padding:0 3px; }
 
     .eai-msg-user { align-items:flex-end; }
     .eai-msg-user .eai-bubble {
       background: rgba(124,106,247,0.18);
       border: 1px solid rgba(124,106,247,0.28);
       color: #cfc8ff;
       border-radius: 12px 12px 3px 12px;
       max-width: 88%;
     }
 
     .eai-msg-ai { align-items:flex-start; }
     .eai-msg-ai .eai-bubble {
       background: rgba(255,255,255,0.035);
       border: 1px solid rgba(255,255,255,0.07);
       border-left: 2px solid #7c6af7;
       color: #c0c0dc;
       border-radius: 3px 12px 12px 12px;
       max-width: 92%;
     }
 
     .eai-bubble { padding: 9px 13px; font-size:12.5px; line-height:1.6; word-break:break-word; user-select:text; }
 
     .eai-tag {
       display:inline-flex; align-items:center; gap:5px;
       font-size:10.5px; padding: 3px 9px; border-radius:20px;
       font-weight:600; letter-spacing:0.05em; text-transform:uppercase;
     }
     .eai-tag-type {
       background: rgba(124,106,247,0.12);
       border: 1px solid rgba(124,106,247,0.22);
       color: #a090e8;
     }
     .eai-tag-ok {
       background: rgba(80,200,120,0.1);
       border: 1px solid rgba(80,200,120,0.22);
       color: #7dd69e;
     }
     .eai-tag-err {
       background: rgba(247,100,90,0.1);
       border: 1px solid rgba(247,100,90,0.22);
       color: #f29090;
     }
 
     /* ── Thinking/Loading ── */
     .eai-thinking {
       display:flex; align-items:center; gap:8px;
       color: #7070a0; font-size:12px; padding:4px 2px;
     }
     .eai-dots { display:flex; gap:4px; }
     .eai-dot {
       width:6px; height:6px; border-radius:50%;
       background: #7c6af7;
       animation: eai-bounce 1.2s ease-in-out infinite;
     }
     .eai-dot:nth-child(2) { animation-delay:0.2s; }
     .eai-dot:nth-child(3) { animation-delay:0.4s; }
     @keyframes eai-bounce {
       0%,80%,100% { transform:scale(1); opacity:0.5; }
       40% { transform:scale(1.3); opacity:1; }
     }
 
     /* ── Settings ── */
     .eai-settings-view {
       flex:1; display:none; flex-direction:column;
       overflow-y:auto; padding:18px;
     }
     .eai-settings-view.eai-active { display:flex; }
     .eai-settings-content { display:flex; flex-direction:column; gap:10px; }
     .eai-settings-label { font-size:10.5px; color:#7070a0; text-transform:uppercase; letter-spacing:0.08em; font-weight:700; margin:0; }
     .eai-key-input {
       background: rgba(255,255,255,0.06);
       border: 1px solid rgba(255,255,255,0.1);
       border-radius: 9px; color: #dcdcf0;
       font-family: inherit; font-size:12px;
       padding: 9px 13px; outline: none;
       transition: border-color 0.14s, box-shadow 0.14s;
       user-select:text;
     }
     .eai-key-input:focus {
       border-color: rgba(124,106,247,0.5);
       box-shadow: 0 0 0 3px rgba(124,106,247,0.1);
     }
     .eai-save-btn {
       background: linear-gradient(135deg,#7c6af7,#9d8cf7);
       border:none; border-radius:9px; color:#fff;
       font-family:inherit; font-size:12.5px; font-weight:700;
       padding: 9px; cursor:pointer; letter-spacing:0.03em;
       transition: all 0.15s;
     }
     .eai-save-btn:hover {
       background: linear-gradient(135deg,#9d8cf7,#b5a8f8);
       transform:translateY(-1px);
       box-shadow:0 5px 16px rgba(124,106,247,0.35);
     }
     .eai-settings-hint { font-size:11px; color:#505068; line-height:1.6; margin:0; }
     .eai-settings-hint a { color:#7c6af7; text-decoration:none; }
     .eai-settings-hint a:hover { text-decoration:underline; }
 
     /* ── Input Bar ── */
     .eai-input-bar { padding:10px 12px 12px; border-top:1px solid rgba(255,255,255,0.05); }
     .eai-input-wrap {
       display:flex; align-items:flex-end; gap:8px;
       background: rgba(255,255,255,0.05);
       border: 1px solid rgba(255,255,255,0.09);
       border-radius: 13px; padding: 8px 10px;
       transition: border-color 0.15s, box-shadow 0.15s;
     }
     .eai-input-wrap:focus-within {
       border-color: rgba(124,106,247,0.38);
       box-shadow: 0 0 0 3px rgba(124,106,247,0.08);
     }
     .eai-textarea {
       flex:1; background:none; border:none; color:#dcdcf0;
       font-family:inherit; font-size:13px;
       outline:none; resize:none; max-height:90px;
       scrollbar-width:none; line-height:1.5;
       user-select:text;
     }
     .eai-textarea::placeholder { color:#404058; }
     .eai-send-btn {
       background: linear-gradient(135deg,#7c6af7,#9d8cf7);
       border:none; border-radius:9px; color:#fff; cursor:pointer;
       padding: 7px 10px; display:flex; align-items:center;
       flex-shrink:0; transition:all 0.14s; margin-bottom:1px;
     }
     .eai-send-btn:hover { transform:scale(1.08); box-shadow:0 4px 14px rgba(124,106,247,0.38); }
     .eai-send-btn:disabled { opacity:0.4; cursor:not-allowed; transform:none; }
     .eai-input-hint { font-size:10px; color:#33334a; text-align:center; margin-top:7px; letter-spacing:0.03em; }
   `;
 
   // ─────────────────────────────────────────────
   // PANEL CREATION
   // ─────────────────────────────────────────────
   function createPanel() {
     if (document.getElementById('eai-panel')) return;
 
     // Inject styles
     if (!document.getElementById('eai-styles')) {
       const styleEl = document.createElement('style');
       styleEl.id = 'eai-styles';
       styleEl.textContent = STYLES;
       document.head.appendChild(styleEl);
     }
 
     const panel = document.createElement('div');
     panel.id = 'eai-panel';
     panel.innerHTML = PANEL_HTML;
     document.body.appendChild(panel);
 
     wireUpPanel(panel);
     makeDraggable(panel);
   }
 
   // ─────────────────────────────────────────────
   // WIRE-UP LISTENERS
   // ─────────────────────────────────────────────
   function wireUpPanel(panel) {
     const messagesEl    = panel.querySelector('#eai-messages');
     const settingsView  = panel.querySelector('#eai-settings-view');
     const textarea      = panel.querySelector('#eai-textarea');
     const sendBtn       = panel.querySelector('#eai-send-btn');
     const keyInput      = panel.querySelector('#eai-key-input');
     const saveBtn       = panel.querySelector('#eai-save-btn');
     const minimizeBtn   = panel.querySelector('#eai-minimize-btn');
     const chevron       = panel.querySelector('#eai-chevron');
     const clearBtn      = panel.querySelector('#eai-clear-btn');
     const settingsBtn   = panel.querySelector('#eai-settings-btn');
 
     let isSettingsOpen = false;
 
     // Pre-fill saved key
     getApiKey().then(k => { if (k) keyInput.value = k; });
 
     // ── Minimize ──
     minimizeBtn.addEventListener('click', () => {
       panel.classList.toggle('eai-minimized');
       const minimized = panel.classList.contains('eai-minimized');
       chevron.setAttribute('points', minimized ? '6 9 12 15 18 9' : '18 15 12 9 6 15');
     });
 
     // ── Clear ──
     clearBtn.addEventListener('click', () => {
       messagesEl.innerHTML = '';
       resetWelcome(messagesEl);
     });
 
     // ── Settings toggle ──
     settingsBtn.addEventListener('click', () => {
       isSettingsOpen = !isSettingsOpen;
       if (isSettingsOpen) {
         settingsView.classList.add('eai-active');
         messagesEl.style.display = 'none';
       } else {
         settingsView.classList.remove('eai-active');
         messagesEl.style.display = '';
       }
     });
 
     // ── Save API key ──
     saveBtn.addEventListener('click', async () => {
       const key = keyInput.value.trim();
       await saveApiKey(key);
       saveBtn.textContent = '✓ Saved!';
       setTimeout(() => { saveBtn.textContent = 'Save Key'; }, 2000);
       isSettingsOpen = false;
       settingsView.classList.remove('eai-active');
       messagesEl.style.display = '';
     });
 
     // ── Textarea auto-resize ──
     textarea.addEventListener('input', () => {
       textarea.style.height = 'auto';
       textarea.style.height = Math.min(textarea.scrollHeight, 90) + 'px';
     });
 
     // ── Enter to send ──
     textarea.addEventListener('keydown', (e) => {
       if (e.key === 'Enter' && !e.shiftKey) {
         e.preventDefault();
         handleSend();
       }
     });
     sendBtn.addEventListener('click', handleSend);
 
     // ── Chip examples ──
     bindChips(messagesEl, textarea);
 
     // ─────────────── SEND HANDLER ───────────────
     async function handleSend() {
       const text = textarea.value.trim();
       if (!text) return;
 
       const apiKey = await getApiKey();
       if (!apiKey) {
         appendAiMessage(messagesEl, null, '⚠ Please add your Anthropic API key in Settings (gear icon).', true);
         return;
       }
 
       // Remove welcome block if present
       const welcome = panel.querySelector('#eai-welcome');
       if (welcome) welcome.remove();
 
       textarea.value = '';
       textarea.style.height = 'auto';
       sendBtn.disabled = true;
 
       appendUserMessage(messagesEl, text);
       const thinkingEl = appendThinking(messagesEl);
 
       try {
         const result = await callClaude(apiKey, text);
 
         thinkingEl.remove();
 
         if (!result.elements || result.elements.length === 0) {
           throw new Error('No elements returned from AI.');
         }
 
         const excalidrawEls = convertElements(result.elements);
 
         // Send to page context → inject.js → excalidrawAPI
         window.postMessage({
           source: SOURCE_EXT,
           type: 'ADD_ELEMENTS',
           elements: excalidrawEls,
         }, '*');
 
         appendAiMessage(
           messagesEl,
           result.type,
           `Generated <strong>${excalidrawEls.length}</strong> elements for "<em>${escHtml(result.title ?? text)}</em>". Check your canvas!`,
           false,
           true
         );
 
       } catch (err) {
         thinkingEl.remove();
         appendAiMessage(messagesEl, null, `Error: ${escHtml(err.message)}`, true);
       }
 
       sendBtn.disabled = false;
     }
   }
 
   // ─────────────────────────────────────────────
   // MESSAGE BUILDERS
   // ─────────────────────────────────────────────
   function appendUserMessage(container, text) {
     const div = document.createElement('div');
     div.className = 'eai-msg eai-msg-user';
     div.innerHTML = `
       <div class="eai-msg-label">you</div>
       <div class="eai-bubble">${escHtml(text)}</div>
     `;
     container.appendChild(div);
     scrollBottom(container);
   }
 
   function appendAiMessage(container, type, htmlText, isError = false, isSuccess = false) {
     const div = document.createElement('div');
     div.className = 'eai-msg eai-msg-ai';
     div.innerHTML = `
       <div class="eai-msg-label">ai</div>
       ${type ? `<div class="eai-tag eai-tag-type">${escHtml(type)}</div>` : ''}
       <div class="eai-bubble">${htmlText}</div>
       ${isSuccess ? '<div class="eai-tag eai-tag-ok" style="margin-top:4px">✓ Added to canvas</div>' : ''}
       ${isError ? '<div class="eai-tag eai-tag-err" style="margin-top:4px">✗ Failed</div>' : ''}
     `;
     container.appendChild(div);
     scrollBottom(container);
   }
 
   function appendThinking(container) {
     const div = document.createElement('div');
     div.className = 'eai-msg eai-msg-ai';
     div.innerHTML = `
       <div class="eai-msg-label">ai</div>
       <div class="eai-thinking">
         <div class="eai-dots">
           <div class="eai-dot"></div>
           <div class="eai-dot"></div>
           <div class="eai-dot"></div>
         </div>
         Generating…
       </div>
     `;
     container.appendChild(div);
     scrollBottom(container);
     return div;
   }
 
   function resetWelcome(container) {
     container.innerHTML = '';
     const welcome = document.createElement('div');
     welcome.id = 'eai-welcome';
     welcome.className = 'eai-welcome';
     welcome.innerHTML = `
       <div class="eai-welcome-star">✦</div>
       <p class="eai-welcome-text">Describe what to draw — I'll generate it on your canvas.</p>
       <div class="eai-chips">
         <button class="eai-chip" data-text="cup sticker">☕ cup sticker</button>
         <button class="eai-chip" data-text="login page UI wireframe">🖥 login page UI</button>
         <button class="eai-chip" data-text="system design for Uber">🏗 Uber system design</button>
         <button class="eai-chip" data-text="user signup flowchart">📊 signup flowchart</button>
         <button class="eai-chip" data-text="book sticker">📚 book sticker</button>
         <button class="eai-chip" data-text="dashboard with sidebar and charts wireframe">📱 dashboard UI</button>
       </div>
     `;
     container.appendChild(welcome);
     bindChips(container, document.querySelector('#eai-textarea'));
   }
 
   function bindChips(container, textarea) {
     container.querySelectorAll('.eai-chip').forEach(btn => {
       btn.addEventListener('click', () => {
         if (textarea) {
           textarea.value = btn.dataset.text;
           textarea.focus();
         }
       });
     });
   }
 
   // ─────────────────────────────────────────────
   // DRAGGABLE
   // ─────────────────────────────────────────────
   function makeDraggable(panel) {
     const handle = panel.querySelector('.eai-header');
     let dragging = false, ox, oy, startX, startY;
 
     handle.addEventListener('mousedown', (e) => {
       if (e.target.closest('.eai-icon-btn')) return;
       dragging = true;
       const rect = panel.getBoundingClientRect();
       ox = rect.left; oy = rect.top;
       startX = e.clientX; startY = e.clientY;
       panel.style.right = 'auto'; panel.style.bottom = 'auto';
       panel.style.left = ox + 'px'; panel.style.top = oy + 'px';
       document.body.style.userSelect = 'none';
     });
 
     document.addEventListener('mousemove', (e) => {
       if (!dragging) return;
       panel.style.left = (ox + e.clientX - startX) + 'px';
       panel.style.top  = (oy + e.clientY - startY) + 'px';
     });
 
     document.addEventListener('mouseup', () => {
       dragging = false;
       document.body.style.userSelect = '';
     });
   }
 
   // ─────────────────────────────────────────────
   // UTILS
   // ─────────────────────────────────────────────
   function escHtml(str) {
     return String(str ?? '')
       .replace(/&/g,'&amp;').replace(/</g,'&lt;')
       .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
   }
 
   function scrollBottom(el) { el.scrollTop = el.scrollHeight; }
 
   // ─────────────────────────────────────────────
   // LISTEN FOR INJECT RESPONSES (optional logging)
   // ─────────────────────────────────────────────
   window.addEventListener('message', (event) => {
     if (event.source !== window || !event.data) return;
     if (event.data.source !== SOURCE_INJ) return;
 
     if (event.data.type === 'ADD_ERROR') {
       console.warn('[Excalidraw AI] Canvas insert error:', event.data.message);
     }
   });
 
   // ─────────────────────────────────────────────
   // BOOT
   // ─────────────────────────────────────────────
   function boot() {
     injectPageScript();
     createPanel();
   }
 
   if (document.readyState === 'loading') {
     document.addEventListener('DOMContentLoaded', boot);
   } else {
     boot();
   }
 
 })();