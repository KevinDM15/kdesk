// Opens a program in a modal window over the tab, in the focused pane's folder, on the machine of the
// active space (this computer, or the ssh machine it lives on). A key bound to `mod.open:<this mod>` runs
// this once: it closes its own 1px overlay, then shows the program's terminal. The session is remembered
// per machine, so pressing the key again re-attaches to it instead of starting another.
// nvim also listens on a socket (here or on the remote machine), so a request to open a file (the Files panel puts
// `launch.request` = { name, file, on, line?, at } in shared state) opens it in the running nvim, or starts nvim on it.
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, openOverlay, notify, focused, panes, spaces, terminals, shared, setShared, checking } from "herdr";

function where() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder || null, machine: space?.machine ?? null };
}

// hc reports errors as {"error":{"message","hint"}}: show both, never raw JSON.
function why(text) {
  if (!text) return "";
  try { const e = JSON.parse(text).error; return [e?.message, e?.hint].filter(Boolean).join(" · ") || text; } catch { return text; }
}

// Single-quotes a string so any shell (sh, bash, zsh, fish) reads it back as is: it's -> 'it'\''s'
export const shq = s => `'${String(s).replace(/'/g, "'\\''")}'`;

// The command that runs `program args` through the user's login+interactive shell (-lic) on a remote machine, so PATH
// entries from .zshrc/.profile (nvm, ~/.local/bin) apply as when typing the command there. The arguments travel
// quoted (shq) inside the string that shell runs, so spaces, quotes and $ in a file name stay literal.
export const remoteArgv = (program, args = []) =>
  ["sh", "-c", 'exec "${SHELL:-/bin/sh}" -lic "exec $0 $1"', program, args.map(shq).join(" ")];

export function launcher(name, program) {
  return class Launch extends View {
    init(_props, cx) {
      const overlay = props()?.overlay;
      if (checking() || !overlay) return;
      const fail = body => notify({ title: `Cannot open ${name}`, body, level: "error" });
      const show = address => openOverlay({
        layout: { id: `launch-${name}`, type: "block", content: { terminal: address } },
        kind: "dialog", modal: true, width: 0.88, height: 0.86,
      });
      // Closing this 1px overlay cancels this copy's pending tasks, so the work finishes first. Then it is
      // closed and the terminal window opens in the same step: closing it after would hand the keyboard back
      // to the pane underneath.
      let closed = false;
      const finish = address => { closed = true; closeOverlay(overlay); if (address) show(address); };
      cx.spawn(async () => {
        try {
          const { cwd, machine } = where();
          const key = `launch.${name}.${machine ?? "local"}`, known = shared(key), sockKey = `${key}.sock`;
          // A pending "open this file" request is consumed (once, only if recent, and only for this machine).
          const req = shared("launch.request");
          const file = name === "nvim" && req?.name === name && (req.on ?? null) === machine && Date.now() - (req.at ?? 0) < 8000 ? String(req.file) : null;
          if (req) setShared("launch.request", null);
          const line = file && Number.isInteger(req.line) && req.line > 0 ? req.line : null;

          // Locally the full path is resolved with the user's PATH; on a remote machine see remoteArgv.
          let bin = program;
          if (!machine) {
            const found = await exec("sh", ["-c", 'command -v "$1"', "sh", program]).catch(() => null);
            bin = found?.code === 0 ? found.stdout.trim() : "";
            if (!bin) return fail(`${program} is not on your PATH.`);
          }

          if (known && terminals().some(t => t.address === known)) {
            if (file && shared(sockKey)) {
              if (machine) await exec("sh", ["-c", 'exec "${SHELL:-/bin/sh}" -lic "exec $0 --server $1 --remote $2"', program, shq(shared(sockKey)), shq(file)], { on: machine, timeout: 15000 }).catch(() => null);
              else await exec(bin, ["--server", shared(sockKey), "--remote", file], { timeout: 8000 }).catch(() => null);
              if (line) {                                  // --remote takes no line number, so jump with keys
                const keys = `<C-\\><C-N>:${line}<CR>zz`;
                if (machine) await exec("sh", ["-c", 'exec "${SHELL:-/bin/sh}" -lic "exec $0 --server $1 --remote-send $2"', program, shq(shared(sockKey)), shq(keys)], { on: machine, timeout: 15000 }).catch(() => null);
                else await exec(bin, ["--server", shared(sockKey), "--remote-send", keys], { timeout: 8000 }).catch(() => null);
              }
            }
            return finish(known);
          }
          if (!cwd) return fail("No folder to start in.");

          let argv, sock = null;
          if (name === "nvim") {
            // nvim listens on a socket so later requests reuse this session. The home folder is asked on the machine
            // nvim runs on (this one, or the ssh machine); if that fails nvim still starts, just without a socket.
            const home = (await exec("sh", ["-c", 'mkdir -p "$HOME/.local/state" && printf %s "$HOME"'], { ...(machine ? { on: machine } : {}), timeout: 15000 }).catch(() => null))?.stdout ?? "";
            if (home) sock = `${home}/.local/state/herdr-nvim-${Date.now().toString(36)}.sock`;
            const a = [...(sock ? ["--listen", sock] : []), ...(line ? [`+${line}`] : []), ...(file ? [file] : [])];
            argv = machine ? remoteArgv(program, a) : [bin, ...a];
          } else argv = machine ? remoteArgv(program) : [bin];
          const args = ["run", ...(machine ? ["--on", machine] : []), "--bg", "--no-parent", "--rm", "--json", "--cwd", cwd, "--", ...argv];
          const r = await exec("hc", args).catch(() => null);
          let address = null;
          try { address = JSON.parse(r?.stdout ?? "").address; } catch { /* reported below */ }
          if (!address) return fail(why(r?.stderr?.trim() || r?.stdout?.trim()) || "hc run did not start a terminal.");
          if (machine && !address.includes("/")) address = `${machine}/${address}`;
          setShared(key, address);
          setShared(sockKey, sock);
          finish(address);
        } finally { if (!closed) closeOverlay(overlay); }
      });
    }

    render() { return div(); }
  };
}
