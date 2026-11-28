// Brings an image from an ssh machine to this computer so the preview can show it. image() only reads files under
// Herdr's own folder, and readTextFile / writeTextFile stop at 1 MiB of text, so the file travels as base64 through
// the app's own exec channel (`on`), in pieces: 3 MiB of the file per remote call (about 4 MiB of base64, under exec's
// 8 MiB output cap), each decoded here in small slices (under the OS argument limit) and appended to `dest`.
// `exec` is injected, so the whole thing runs in tests without a machine. A new module in the folder, so a mod update
// does not overwrite it.
export const REMOTE_IMAGE_MAX = 25 * 1024 * 1024;
const CHUNK = 3 * 1024 * 1024;       // bytes of the file per remote call (a multiple of 3: chunks join as valid base64)
const PIECE = 480 * 1024;            // base64 characters decoded per local call (a multiple of 4)

// Returns { size } on success, { error } with a message, or { cancelled: true }.
export async function fetchRemoteImage(exec, on, abs, dest, { cancelled = () => false, max = REMOTE_IMAGE_MAX } = {}) {
  const wc = await exec("sh", ["-c", 'wc -c < "$1"', "_", abs], { on, timeout: 30000 });
  const size = Number(wc.stdout.trim());
  if (wc.code !== 0 || !Number.isFinite(size) || size <= 0) return { error: "Cannot read this image on the remote machine" };
  if (size > max) return { error: `Image too large to preview over ssh (over ${Math.round(max / 1048576)} MB)` };
  const init = await exec("sh", ["-c", ': > "$1"', "_", dest]);
  if (init.code !== 0) return { error: "Cannot write the preview file" };
  for (let i = 0; i * CHUNK < size; i++) {
    if (cancelled()) return { cancelled: true };
    const r = await exec("sh", ["-c", 'dd if="$1" bs=3145728 skip="$2" count=1 2>/dev/null | base64 | tr -d "\\n"', "_", abs, String(i)], { on, timeout: 120000 });
    if (r.code !== 0 || !r.stdout) return { error: "The transfer from the remote machine failed" };
    for (let p = 0; p < r.stdout.length; p += PIECE) {
      if (cancelled()) return { cancelled: true };
      const w = await exec("sh", ["-c", 'printf %s "$1" | base64 --decode >> "$2"', "_", r.stdout.slice(p, p + PIECE), dest]);
      if (w.code !== 0) return { error: "Could not save the image" };
    }
  }
  const got = Number((await exec("sh", ["-c", 'wc -c < "$1"', "_", dest])).stdout.trim());
  return got === size ? { size } : { error: `The image arrived incomplete (${got} of ${size} bytes)` };
}
