// The DB panel's connections: each space has its own list, so connections never mix between projects. Kept in Herdr's
// shared state (shared.json, never in the kdesk repository); passwords are never here, only in the Keychain.
// Pure, so it can be tested alone.
import { ENGINES } from "./connect.js";

export const spaceKey = space => `omarchy-db.space.${space?.name ?? ""}`;

export const newId = () => `db${Array.from({ length: 10 }, () => "0123456789abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 36)]).join("")}`;

export const upsert = (list, conn) => (list.some(c => c.id === conn.id) ? list.map(c => (c.id === conn.id ? conn : c)) : [...list, conn]);

// A copy with the same settings, a new id and a name not taken yet ("x (copy)", "x (copy 2)", ...).
export function cloneConn(list, c) {
  const names = new Set(list.map(x => x.name));
  let name = `${c.name} (copy)`;
  for (let n = 2; names.has(name); n++) name = `${c.name} (copy ${n})`;
  return { ...c, id: newId(), name };
}

export const removeConn = (list, id) => list.filter(c => c.id !== id);

// null when it can be saved, else what to fix.
export function validate(c) {
  if ("password" in c) return "internal: a password must not be stored with the connection";
  if (!String(c.name ?? "").trim()) return "Give it a name";
  if (!ENGINES[c.engine]) return "Choose the database";
  if (c.engine === "sqlite") return String(c.file ?? "").trim() ? null : "The database file is missing";
  if (!String(c.host ?? "").trim()) return "Host is missing";
  if (!String(c.user ?? "").trim()) return "User is missing";
  if (c.port !== undefined && c.port !== "" && !(Number(c.port) >= 1 && Number(c.port) <= 65535)) return "Port must be 1 to 65535";
  return null;
}
