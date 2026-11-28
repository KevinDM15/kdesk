// Runs the file operations (ops.js) on an ssh machine: every program they start goes through `exec(..., { on })`, which
// Herdr runs on that machine (null: this computer). Nothing in ops.js knows about machines; this wrapper is the only seam.
import { makeOps } from "./ops.js";

export const withOn = (exec, on) => (cmd, args, opts) => exec(cmd, args, { ...opts, ...(on ? { on } : {}) });
export const opsOn = (exec, on) => makeOps(withOn(exec, on));
