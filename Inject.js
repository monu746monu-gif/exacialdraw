/**
 * inject.js — Runs in the PAGE context (not extension context)
 * This script can access window.excalidrawAPI, which is set by Excalidraw's web app.
 * It communicates with content.js via window.postMessage.
 */
(function () {
    'use strict';
  
    const SOURCE_EXT = 'excalidraw-ai-ext';
    const SOURCE_INJ = 'excalidraw-ai-inject';
  
    /**
     * Attempt to add elements to the Excalidraw scene.
     * Retries up to 20 times with 400ms intervals if the API isn't ready yet.
     */
    function addElementsToScene(elements) {
      let attempts = 0;
  
      const tryInsert = () => {
        const api = window.excalidrawAPI;
        if (!api) {
          if (attempts++ < 20) {
            setTimeout(tryInsert, 400);
          } else {
            window.postMessage({ source: SOURCE_INJ, type: 'ADD_ERROR', message: 'Excalidraw API not found after retries.' }, '*');
          }
          return;
        }
  
        try {
          const existing = api.getSceneElements() || [];
          api.updateScene({ elements: [...existing, ...elements] });
  
          // Scroll canvas to new elements
          if (typeof api.scrollToContent === 'function') {
            api.scrollToContent(elements, { fitToViewport: false, animate: true });
          }
  
          window.postMessage({ source: SOURCE_INJ, type: 'ADD_SUCCESS', count: elements.length }, '*');
        } catch (err) {
          window.postMessage({ source: SOURCE_INJ, type: 'ADD_ERROR', message: err.message }, '*');
        }
      };
  
      tryInsert();
    }
  
    // Listen for messages from content.js
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      if (!event.data || event.data.source !== SOURCE_EXT) return;
  
      if (event.data.type === 'ADD_ELEMENTS') {
        addElementsToScene(event.data.elements);
      }
    });
  
    // Signal that the inject script is loaded and ready
    window.postMessage({ source: SOURCE_INJ, type: 'READY' }, '*');
  })();