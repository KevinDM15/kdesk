// Picks one vivid accent colour from a cover, for the Herdr UI.
// Input: the bytes of a small BMP (the mod makes it with `sips -z 16 16 -s format bmp`), as a Uint8Array.
// Output: "#rrggbb" tuned to read on a dark interface, or null when the cover has no real colour (greyscale).

function hsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, s, l];
}

function rgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255));
}

const hex = ([r, g, b]) => `#${[r, g, b].map(v => v.toString(16).padStart(2, "0")).join("")}`;

// Pixels of a BMP: the header says where the pixels start, how wide it is and how many bits per pixel.
export function bmpPixels(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 54 || v.getUint16(0, false) !== 0x424d) return [];
  const offset = v.getUint32(10, true), width = v.getInt32(18, true), height = Math.abs(v.getInt32(22, true)), bpp = v.getUint16(28, true);
  if (width <= 0 || height <= 0 || (bpp !== 24 && bpp !== 32)) return [];
  const step = bpp / 8, stride = Math.ceil((width * step) / 4) * 4, out = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = offset + y * stride + x * step;
      if (i + 2 >= bytes.length) continue;
      out.push([bytes[i + 2], bytes[i + 1], bytes[i]]); // BMP stores B, G, R
    }
  }
  return out;
}

export function pickAccent(pixels) {
  // Twelve hue buckets; each pixel votes with how vivid and how mid-bright it is (greys and near-black/white do not count).
  const buckets = Array.from({ length: 12 }, () => ({ weight: 0, sum: [0, 0, 0], n: 0 }));
  for (const p of pixels) {
    const [h, s, l] = hsl(p);
    if (s < 0.22 || l < 0.12 || l > 0.9) continue;
    const w = s * (1 - Math.abs(2 * l - 1) * 0.6);
    const b = buckets[Math.min(11, Math.floor(h / 30))];
    b.weight += w; b.n++; b.sum[0] += p[0]; b.sum[1] += p[1]; b.sum[2] += p[2];
  }
  const best = buckets.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight < 0.35 || best.n === 0) return null;
  const [h, s] = hsl(best.sum.map(v => v / best.n));
  // Readable on a dark UI: keep the hue, but force a strong saturation and a light-enough tone.
  return hex(rgb([h, Math.max(s, 0.6), 0.62]));
}

// settings.json with `colors.accent` set to `color` (or given back when `color` is null).
// `state` = { mine, orig }: the value this mod wrote last, and the accent the person had before it. It never
// touches an accent the person changed by hand since. Returns { text, state }, or null when nothing changes.
export function withAccent(text, color, state = {}) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const colors = { ...(d.colors && typeof d.colors === "object" && !Array.isArray(d.colors) ? d.colors : {}) };
  const cur = colors.accent, st = { mine: state.mine ?? null, orig: state.orig ?? null };
  if (color) {
    if (cur === color) return st.mine === color ? null : { text, state: { ...st, mine: color } };
    if (cur && cur !== st.mine && st.orig == null) st.orig = cur; // the person's own accent: give it back later
    colors.accent = color; st.mine = color;
  } else {
    if (st.mine == null) return null;
    if (cur !== st.mine) return { text, state: { mine: null, orig: null } }; // changed by hand since: leave it
    if (st.orig) colors.accent = st.orig; else delete colors.accent;
    st.mine = null; st.orig = null;
  }
  const out = { ...d };
  if (Object.keys(colors).length) out.colors = colors; else delete out.colors;
  return { text: JSON.stringify(out, null, 2) + "\n", state: st };
}
