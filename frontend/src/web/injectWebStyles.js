import { Platform } from 'react-native';

/** One-time global CSS so Expo web feels like a real product site. */
export function injectWebStyles() {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;

  // Allow re-injecting updated styles during development
  const existing = document.getElementById('genda-web-styles');
  if (existing) existing.remove();

  const fontLink = document.getElementById('genda-fonts');
  if (!fontLink) {
    const link = document.createElement('link');
    link.id = 'genda-fonts';
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,500;600;700;800&family=Syne:wght@700;800&display=swap';
    document.head.appendChild(link);
  }

  const style = document.createElement('style');
  style.id = 'genda-web-styles';
  style.textContent = `
    html, body, #root {
      height: 100%;
      margin: 0;
      padding: 0;
    }
    html { -webkit-text-size-adjust: 100%; }
    body {
      overflow: hidden;
      background: #F7F8FC;
      font-family: "DM Sans", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
      color: #1A1D26;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
    }
    /* GENDA brand cube — GPU-friendly CSS 3D on web */
    [data-genda-cube="1"] {
      transform-style: preserve-3d;
      will-change: transform;
    }
    [data-genda-cube-face="1"] {
      transform-style: preserve-3d;
      backface-visibility: hidden;
      -webkit-backface-visibility: hidden;
    }

    #root {
      display: flex;
      flex-direction: column;
      min-height: 100%;
    }
    * { box-sizing: border-box; }
    ::selection {
      background: rgba(123, 97, 255, 0.28);
      color: #1A1D26;
    }
    a { color: inherit; }
    .leaflet-container {
      width: 100%;
      height: 100%;
      font: inherit;
      z-index: 0;
      border-radius: 0;
    }
    ::-webkit-scrollbar { width: 10px; height: 10px; }
    ::-webkit-scrollbar-thumb {
      background: rgba(26, 29, 38, 0.22);
      border-radius: 8px;
    }
    ::-webkit-scrollbar-track { background: transparent; }
    input, textarea, select, button { font: inherit; }
    /* Clickable feel */
    [role="button"],
    button,
    a,
    .css-view-g5y9jx[data-testid],
    div[tabindex="0"] {
      cursor: pointer;
    }
    input, textarea {
      cursor: text;
    }
    /* Soft hover for pressables on desktop */
    @media (hover: hover) and (pointer: fine) {
      [role="button"]:hover {
        filter: brightness(0.985);
      }
    }
    [data-focusable="true"]:focus-visible,
    button:focus-visible,
    a:focus-visible,
    input:focus-visible,
    textarea:focus-visible {
      outline: 2px solid #7B61FF;
      outline-offset: 2px;
    }
    /* Keep forms readable on large screens */
    input, textarea {
      max-width: 100%;
    }
    .genda-pin {
      background: transparent !important;
      border: none !important;
    }
    .genda-pin-inner {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2px solid #fff;
      box-shadow: 0 2px 8px rgba(12,14,22,0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font: 800 11px/1 "DM Sans", system-ui, sans-serif;
      letter-spacing: -0.02em;
    }
    .genda-pin-poi {
      width: 24px;
      height: 24px;
      font-size: 10px;
    }
    .genda-pin-label {
      position: absolute;
      left: 50%;
      top: 30px;
      transform: translateX(-50%);
      white-space: nowrap;
      background: rgba(255,255,255,0.94);
      color: #1A1D26;
      font: 700 10px/1.2 "DM Sans", system-ui, sans-serif;
      padding: 2px 6px;
      border-radius: 6px;
      box-shadow: 0 2px 8px rgba(12,14,22,0.18);
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Hide any third-party Google Maps key / watermark overlays */
    .gm-err-container,
    .gm-style-cc,
    .gm-err-message,
    .gm-err-icon,
    .gm-err-autocomplete,
    .gm-style,
    a[href*="cloud.google.com/maps-platform"],
    a[href*="developers.google.com/maps"],
    [class*="gm-err"],
    [class*="gm-style"],
    [data-genda-hidden-keymsg="1"],
    .gm-style img[src*="google"],
    iframe[src*="google.com/maps"],
    iframe[src*="maps.googleapis.com"],
    div[style*="API key"],
    div[style*="Api key"],
    div[style*="api key"] {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      max-height: 0 !important;
      overflow: hidden !important;
      opacity: 0 !important;
      pointer-events: none !important;
      position: absolute !important;
      left: -9999px !important;
    }
    /* MapLibre canvas host always fills */
    .maplibregl-map,
    .maplibregl-canvas-container,
    .maplibregl-canvas {
      width: 100% !important;
      height: 100% !important;
    }
    .maplibregl-ctrl-attrib {
      display: none !important;
    }
    /* OpenStreetMap / Leaflet always fill the map host */
    .leaflet-tile-pane {
      z-index: 200 !important;
    }
    .leaflet-overlay-pane {
      z-index: 400 !important;
    }
    .leaflet-marker-pane {
      z-index: 600 !important;
    }
    .leaflet-control-attribution {
      display: none !important;
    }
    @media (max-width: 719px) {
      body { overflow: auto; }
    }
    /* Hero images: crisp cover crop on every breakpoint */
    img {
      max-width: 100%;
    }
    [data-genda-hero] img,
    [data-genda-hero="1"] img {
      width: 100% !important;
      height: 100% !important;
      object-fit: cover !important;
      display: block;
    }
  `;
  document.head.appendChild(style);

  const metaViewport = document.querySelector('meta[name="viewport"]');
  if (metaViewport) {
    metaViewport.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=5, viewport-fit=cover'
    );
  }

  if (!document.title || document.title === 'frontend' || document.title.includes('Expo')) {
    document.title = 'GENDA — Safe. Fast. Nearby.';
  }

  const KEY_MSG =
    /api\s*key\s*required|api\s*key\s*not\s*found|carto\.com\/basemaps|missing.?key.?map.?error|for\s+development\s+purposes\s+only|do\s+you\s+own\s+this\s+website|this\s+page\s+can.?t\s+load\s+google\s+maps|google\s+maps\s+javascript\s+api|oops!\s*something\s+went\s+wrong|get\s+an\s+api\s+key|maps\.googleapis|google\s+maps\s+platform/i;

  const killGoogleMapsNodes = () => {
    document
      .querySelectorAll(
        'script[src*="maps.googleapis.com"], script[src*="maps.gstatic.com"], link[href*="maps.googleapis.com"], iframe[src*="google.com/maps"], iframe[src*="maps.googleapis.com"], .gm-err-container, .gm-style-cc, .gm-style, [class*="gm-err"]'
      )
      .forEach((el) => {
        try {
          el.remove();
        } catch {
          el.style.setProperty('display', 'none', 'important');
        }
      });
  };

  const scrub = () => {
    killGoogleMapsNodes();
    document.querySelectorAll('div, span, p, a, label, section, article').forEach((el) => {
      if (el.getAttribute('data-genda-hidden-keymsg') === '1') return;
      // Skip MapLibre markers / our own pins
      if (el.closest?.('.maplibregl-marker, .genda-moto, .genda-pin, .user-dot, .genda-poi-wrap')) {
        return;
      }
      const t = String(el.textContent || '');
      if (KEY_MSG.test(t) && t.length < 480) {
        el.style.setProperty('display', 'none', 'important');
        el.setAttribute('data-genda-hidden-keymsg', '1');
        el.textContent = '';
      }
    });
  };

  // Block Google Maps scripts from ever attaching
  if (!window.__gendaBlockGoogleMaps) {
    window.__gendaBlockGoogleMaps = true;
    const blockSrc = (url) =>
      /maps\.googleapis\.com|maps\.gstatic\.com|maps\.google\.com/i.test(String(url || ''));
    const origAppend = Node.prototype.appendChild;
    Node.prototype.appendChild = function gendaAppend(child) {
      try {
        if (child && child.tagName === 'SCRIPT' && blockSrc(child.src)) return child;
        if (child && child.tagName === 'IFRAME' && blockSrc(child.src)) return child;
      } catch {
        /* ignore */
      }
      return origAppend.call(this, child);
    };
  }

  scrub();
  [400, 1200, 3000, 6000].forEach((ms) => setTimeout(scrub, ms));
  if (!window.__gendaKeyScrubber) {
    window.__gendaKeyScrubber = new MutationObserver(() => {
      if (window.__gendaScrubScheduled) return;
      window.__gendaScrubScheduled = true;
      requestAnimationFrame(() => {
        window.__gendaScrubScheduled = false;
        scrub();
      });
    });
    window.__gendaKeyScrubber.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
}
