/**
 * Plain-http LAN support. In a lab, Natija is opened at an address like http://192.168.1.100,
 * which browsers do not treat as a "secure context": crypto.randomUUID() and the async clipboard
 * API are missing there. This module fills the first in and gives the app a clipboard helper that
 * falls back to the old copy command. Imported first by main.tsx.
 */

const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
if (c && typeof c.randomUUID !== 'function' && typeof c.getRandomValues === 'function') {
  // RFC 4122 version 4 UUID from 16 random bytes (getRandomValues works on plain http).
  Object.defineProperty(c, 'randomUUID', {
    configurable: true,
    value: () => {
      const b = c.getRandomValues(new Uint8Array(16));
      b[6] = (b[6]! & 0x0f) | 0x40;
      b[8] = (b[8]! & 0x3f) | 0x80;
      const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  });
}

/** Copy text to the clipboard; resolves false when the browser refuses. Works on plain http too. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to the old way */
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.insetInlineStart = '-9999px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  const selection = document.getSelection();
  const previous = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  if (previous && selection) {
    selection.removeAllRanges();
    selection.addRange(previous);
  }
  return ok;
}
