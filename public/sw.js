// navi service worker: settings for the shared core (public/sw-core.js, from
// _shared/modules/pwa). Change `version` when caching rules change.

self.SW = {
  "version": "navi-v5",
  "pages": [
    "/",
    "/drill/",
    "/drill/play/",
    "/review/",
    "/basics/",
    "/learn/",
    "/terms/",
    "/map/",
    "/career/",
    "/interview/",
    "/prep/",
    "/ask/",
    "/news/",
    "/settings/",
    "/guide/",
    "/login/"
  ],
  "assets": [
    "/favicon.svg",
    "/branding/navi-icon.svg",
    "/manifest.webmanifest"
  ],
  "staticPrefixes": [
    "/_next/static/",
    "/icons/"
  ],
  "skipPrefixes": [
    "/__/"
  ],
  "stripSlash": false,
  "fallback": "/"
};

importScripts('/sw-core.js');
