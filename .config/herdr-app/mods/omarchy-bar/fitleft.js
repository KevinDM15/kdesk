// The top bar's left part (icons, space name, folder, branch) takes exactly the width it needs, so the status chips
// placed after it in the layout (fx, sysmon) sit right next to it. The block is resized to the measured content;
// a live resize is a click Herdr keeps in layouts/.state, never written to the layout file.
// A new module in the folder, so a mod update does not overwrite it (reapply.py wires it in).
import { run, settings } from "herdr";

const PAD = 8;            // room after the last item, before the first chip
let last = 0;

// `width`: the content's measured width, in window px.
export function fitLeft(width) {
  const px = Math.ceil(width / (Number(settings()?.zoom) || 1)) + PAD;
  if (Math.abs(px - last) < 2) return;
  last = px;
  run("layout.resize", { id: "bar-left", px });
}
