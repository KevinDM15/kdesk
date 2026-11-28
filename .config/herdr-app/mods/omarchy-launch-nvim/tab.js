// nvim in a tab of its own, one per space, in the folder of the pane it was opened from; on this computer or on the
// ssh machine the space lives on. Run by "mod.open:omarchy-launch-nvim" (the key, and the Files panel through
// openInNvim, which leaves `launch.request` = { name, file, on, line?, at } in shared state). It opens its own 1px
// overlay, does the work and closes it:
//   no nvim for this space -> a new tab running nvim;  elsewhere -> show that tab;  inside it -> back to where you were.
// nvim listens on a socket, which is how a file is opened in the running one. Quitting nvim closes the tab.
import { View, div } from "gpui-kit";
import { exec, props, closeOverlay, notify, focused, panes, spaces, shared, setShared, run, checking } from "herdr";
import { remoteArgv } from "./launch.js";
import { plan, runArgs, openExpr, startArgs, isGone, bare } from "./tabplan.js";

// hc reports errors as {"error":{"message","hint"}}: show both, never raw JSON.
function why(text) {
  if (!text) return "";
  try { const e = JSON.parse(text).error; return [e?.message, e?.hint].filter(Boolean).join(" · ") || text; } catch { return text; }
}

const randomId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

export function tabLauncher(program) {
  return class NvimTab extends View {
    init(_props, cx) {
      const overlay = props()?.overlay;
      if (checking() || !overlay) return;
      const fail = body => notify({ title: "Cannot open nvim", body, level: "error" });
      // Closing the overlay cancels this copy's pending tasks, so it is closed last, right before the tab is shown.
      let closed = false;
      const finish = () => { if (!closed) { closed = true; closeOverlay(overlay); } };
      cx.spawn(async cx => {
        try {
          const f = focused(), space = spaces().find(s => s.id === f?.space) ?? spaces().find(s => s.active);
          if (!space) return fail("Open a space first.");
          const machine = space.machine ?? null;

          // A pending "open this file" request is consumed once, and only counts if recent and for this machine.
          const req = shared("launch.request");
          if (req) setShared("launch.request", null);
          const asked = req?.name === "nvim" && Date.now() - (req.at ?? 0) < 8000;
          const file = asked && (req.on ?? null) === machine ? String(req.file) : null;
          const line = file && Number.isInteger(req.line) && req.line > 0 ? req.line : null;

          let bin = program;
          if (!machine) {
            const found = await exec("sh", ["-c", 'command -v "$1"', "sh", program]).catch(() => null);
            bin = found?.code === 0 ? found.stdout.trim() : "";
            if (!bin) return fail(`${program} is not on your PATH.`);
          }
          // Talks to a running nvim, here or there (remote: through the login shell, arguments quoted).
          const nvim = args => {
            if (!machine) return exec(bin, args, { timeout: 8000 }).catch(() => null);
            const [cmd, ...rest] = remoteArgv(program, args);
            return exec(cmd, rest, { on: machine, timeout: 15000 }).catch(() => null);
          };

          const key = `launch.nvim.space.${space.id}`;
          const known = shared(key) ?? null;
          // Switching asks nvim nothing (on ssh that was a wait before the tab showed): Herdr knows whether its tab
          // exists, and quitting nvim closes it. Only opening a file talks to it, and that tells if it is gone.
          let next = plan({ known, panes: panes(), current: f?.tab, tabs: space.tabs, asked });
          if (next.action !== "create" && file && known.sock) {
            const opened = await nvim(["--server", known.sock, "--remote-expr", openExpr(file, line)]);
            // A nvim just started may not listen yet, so a refusal only counts after a few seconds.
            if (isGone(opened) && Date.now() - (known.at ?? 0) > 5000) next = { action: "create" };
            else if (opened?.code !== 0) fail("The running nvim did not answer.");
          }
          if (next.action !== "create") {
            if (next.action === "show") setShared(key, { ...known, back: next.back });
            finish();
            if (next.action !== "stay") run("tab.select", { id: next.tab });
            if (next.pane) run("pane.focus", { pane: next.pane });
            return;
          }

          const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
          const cwd = pane?.cwd || f?.cwd || space.folder;
          if (!cwd) return fail("No folder to start in.");
          // The home folder is asked where nvim runs; if that fails nvim still starts, just without a socket.
          const home = (await exec("sh", ["-c", 'mkdir -p "$HOME/.local/state" && printf %s "$HOME"'], { ...(machine ? { on: machine } : {}), timeout: 15000 }).catch(() => null))?.stdout ?? "";
          const sock = home ? `${home}/.local/state/herdr-nvim-${Date.now().toString(36)}.sock` : null;
          const args = startArgs({ sock, line, file });
          const argv = machine ? remoteArgv(program, args) : [bin, ...args];
          const tab = `tb${randomId()}`;
          const r = await exec("hc", runArgs({ machine, space: space.id, tab, cwd, argv })).catch(() => null);
          let address = null;
          try { address = JSON.parse(r?.stdout ?? "").address; } catch { /* reported below */ }
          if (!address) return fail(why(r?.stderr?.trim() || r?.stdout?.trim()) || "hc run did not start a terminal.");
          if (machine && !address.includes("/")) address = `${machine}/${address}`;
          setShared(key, { terminal: address, sock, back: f?.tab ?? null, at: Date.now() });

          // The tab appears a moment later.
          let shown = null;
          for (let i = 0; i < 60 && !shown; i++) {
            shown = panes().find(p => p.terminal === address) ?? null;
            if (!shown) await cx.sleep(50);
          }
          finish();
          run("tab.select", { id: shown?.tab ?? (machine ? `${machine}/${bare(tab)}` : tab) });
          if (shown) run("pane.focus", { pane: shown.pane });
        } catch (e) { fail(String(e?.message ?? e)); }
        finally { finish(); }
      });
    }

    render() { return div(); }
  };
}
