// Pure decisions of the nvim tab launcher (tab.js), with no host imports so they can be tested alone.

// Ids of another machine's things are "machine/id"; labels on that machine use the bare id.
export const bare = id => id.slice(id.indexOf("/") + 1);

// What a launch does, given the nvim this space already has (`known`), the panes, the tab the person is on and
// whether a file was asked for.
export function plan({ known, panes, current, tabs, asked }) {
  const at = known ? panes.find(p => p.terminal === known.terminal) : null;
  if (!at) return { action: "create" };                       // none yet, or it was quit (its tab closed with it)
  if (at.tab !== current) return { action: "show", tab: at.tab, pane: at.pane, back: current };
  // Pressed again inside nvim: back to where it was opened from. A file request never leaves it.
  if (!asked && known.back && known.back !== at.tab && tabs.some(t => t.id === known.back)) return { action: "back", tab: known.back };
  return { action: "stay", tab: at.tab, pane: at.pane };
}

// `hc` arguments that start a terminal which shows up as the tab `tab` of `space`. The program is the terminal
// itself (no shell around it), so quitting it closes the tab.
export const runArgs = ({ machine, space, tab, cwd, argv }) => [
  "run", ...(machine ? ["--on", machine] : []), "--bg", "--no-parent", "--rm", "--json",
  "--label", `herdr.space=${bare(space)}`, "--label", `herdr.tab=${tab}`, "--cwd", cwd, "--", ...argv,
];

// True only when nvim is certainly gone: its socket refuses the connection. No answer at all (busy, a slow ssh link,
// a timeout) is NOT gone: treating it so would start a second nvim and strand the first with its unsaved work.
export const isGone = result => Boolean(result) && result.code !== 0 && /Failed to connect/i.test(`${result.stderr ?? ""}${result.stdout ?? ""}`);

// Expression that opens a file in a running nvim, on `line` if given: one call, run with --remote-expr. It does what
// `--remote` does (`drop`), which is not used because with no server it hangs editing "locally" instead of failing;
// typed keys (--remote-send) arrive late with plugins that take over the command line, and landed on other lines.
export const openExpr = (file, line) =>
  `execute("drop " . fnameescape('${file.replace(/'/g, "''")}'))` + (line ? ` . execute("normal! ${line}Gzz")` : "");

// Arguments for a new nvim. It starts before its tab is on screen, in a taller terminal; the first resize then drags
// the cursor away from the line asked for, so that one resize puts it back (forgotten after 5 s, so a later resize of
// the window moves nothing).
export function startArgs({ sock, line, file }) {
  const settle = `+lua local id = vim.api.nvim_create_autocmd("VimResized", { once = true, callback = function() `
    + `vim.schedule(function() vim.cmd("normal! ${line}Gzz") end) end }) `
    + `vim.defer_fn(function() pcall(vim.api.nvim_del_autocmd, id) end, 5000)`;
  return [...(sock ? ["--listen", sock] : []), ...(line ? [`+${line}`, settle] : []), ...(file ? [file] : [])];
}
