'use strict';
/* A short, stable, filename-safe digest of a picture's source URL: the name "Download images for offline" stores it under
   (data.js downloadMedia), and how exercise-clips.js knows a stored starter picture again. Plain FNV-1a - no crypto (not on
   the iOS WebView's sync API surface) and none needed: it only has to be collision-resistant across one exercise's handful of
   images. Changing it orphans every picture already stored. */
function urlKey(u) {
  let h = 0x811c9dc5;
  const str = (u || '').toString();
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return h.toString(36);
}

module.exports = { urlKey };
