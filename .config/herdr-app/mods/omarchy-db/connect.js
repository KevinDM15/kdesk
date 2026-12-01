// How the DB panel reaches a database: usql URLs, ssh tunnels, and the script that runs one query. Pure, so it can
// be tested alone. A password never appears on a command line (any process can read those with ps): the script reads
// it from the Keychain (macOS) or the Secret Service (Linux) and hands it to usql inside a file only you can read,
// deleted when usql ends.

import { readOnlyTx, readOnlyPrelude } from "./readonly.js";

export const ENGINES = {
  postgres: { label: "PostgreSQL", port: 5432 },
  mysql: { label: "MySQL / MariaDB", port: 3306 },
  sqlserver: { label: "SQL Server", port: 1433 },
  oracle: { label: "Oracle", port: 1521 },
  sqlite: { label: "SQLite", port: 0 },
};

const SERVICE = "herdr-db";
const enc = encodeURIComponent;

// Production sessions are read-only in the database itself, for every transaction (readonly.js explains the layers).
// MySQL gets a statement instead (readonly.js readOnlyPrelude): transaction_read_only only exists from MySQL 5.7.20,
// and an older server or MariaDB refuses the whole connection when the URL names it.
const READ_ONLY_PARAM = { postgres: "default_transaction_read_only=on", sqlite: "_query_only=1" };

// The usql URL. `password` "__PW__" leaves a placeholder the script fills; `localPort`: through a tunnel; `readOnly`:
// a production connection.
export function dsn(c, password = "", localPort = 0, readOnly = false) {
  const url = baseDsn(c, password, localPort), param = readOnly ? READ_ONLY_PARAM[c.engine] : null;
  return param ? `${url}${url.includes("?") ? "&" : "?"}${param}` : url;
}

function baseDsn(c, password, localPort) {
  if (c.engine === "sqlite") return `sqlite:${c.file}`;
  const host = localPort ? "127.0.0.1" : c.host;
  const port = localPort || c.port || ENGINES[c.engine].port;
  const auth = `${enc(c.user ?? "")}${password ? `:${password === "__PW__" ? "__PW__" : enc(password)}` : ""}@`;
  const db = c.database ?? "";
  if (c.engine === "sqlserver") return `sqlserver://${auth}${host}:${port}${db ? `?database=${enc(db)}` : ""}`;
  // PostgreSQL through the pgx driver: usql's other one (pq) breaks on passwords with quotes or spaces.
  return `${c.engine === "postgres" ? "pgx" : c.engine}://${auth}${host}:${port}/${db}`;
}


// One tunnel per connection, shared by every tab and kept across reloads of the panel: its control socket and local
// port live in a private folder named after the connection. A live one (ssh -O check) is reused; a dead one is
// replaced. $1 connection id, $2 ssh host, $3 database host, $4 database port. Prints the local port.
const TUNNEL_DIR = 'd="${TMPDIR:-/tmp}/herdr-db-tunnels"; umask 077; mkdir -p "$d" && chmod 700 "$d" || exit 1; s="$d/$1.sock"; p="$d/$1.port"';
const ENSURE = `${TUNNEL_DIR}
if [ -s "$p" ] && ssh -S "$s" -O check "$2" >/dev/null 2>&1; then cat "$p"; exit 0; fi
rm -f "$s" "$p"
for attempt in 1 2 3; do
  port=$(awk 'BEGIN { srand(); print 20000 + int(rand() * 40000) }')
  if ssh -f -N -M -S "$s" -o ExitOnForwardFailure=yes -o BatchMode=yes -L "127.0.0.1:$port:$3:$4" "$2" </dev/null >/dev/null 2>"$d/$1.err"; then
    rm -f "$d/$1.err"; echo "$port" > "$p"; echo "$port"; exit 0
  fi
  grep -qiE 'forward|address already in use' "$d/$1.err" || { tail -1 "$d/$1.err" >&2; rm -f "$d/$1.err"; exit 1; }
done
rm -f "$d/$1.err"; echo "No free local port for the tunnel" >&2; exit 1`;
export const tunnelEnsure = c => ["sh", ["-c", ENSURE, "sh", c.id, c.ssh, c.host, String(c.port || ENGINES[c.engine].port)]];
export const tunnelEnd = c => ["sh", ["-c", `${TUNNEL_DIR}\nssh -S "$s" -O exit "$2" >/dev/null 2>&1; rm -f "$s" "$p"; exit 0`, "sh", c.id, c.ssh]];

export const keychainArgs = (action, id) => (action === "find"
  ? ["find-generic-password", "-s", SERVICE, "-a", id, "-w"]
  : ["delete-generic-password", "-s", SERVICE, "-a", id]);

// $1 connection id, $2 usql URL with __PW__ where the password goes (or none), $3 the SQL, $4 output flag (-J/-C),
// $5 "ro" for a read-only transaction (same shape, \\begin -read-only); "1" to run it all as one transaction: usql's \\begin/\\commit hold one connection, and ON_ERROR_STOP ends the
// run at the first error, before \\commit, so the connection closes and the database rolls it all back (usql -1 and a
// plain BEGIN do not: usql spreads statements over several connections and carries on after an error). Every byte of the password is percent-encoded, so any character works.
const SCRIPT = `umask 077
d=$(mktemp -d "\${TMPDIR:-/tmp}/herdr-db.XXXXXX") || exit 1
trap 'rm -f "$d/q.sql"; rmdir "$d" 2>/dev/null' EXIT INT TERM
pw=
if command -v security >/dev/null 2>&1; then pw=$(security find-generic-password -s ${SERVICE} -a "$1" -w 2>/dev/null)
elif command -v secret-tool >/dev/null 2>&1; then pw=$(secret-tool lookup service ${SERVICE} account "$1" 2>/dev/null); fi
url=$2
case $url in *__PW__*)
  e=$(printf %s "$pw" | openssl base64 -d -A | od -An -v -tx1 | tr -d ' \\n' | sed 's/../%&/g')
  url=$(printf %s "$url" | sed "s|__PW__|$e|") ;;
esac
sql=$3 fmt=$4 single=$5 prelude=$6
if [ "$single" = 1 ] || [ "$single" = ro ]; then
  begin='\\begin'; [ "$single" = ro ] && begin='\\begin -read-only'   # printf's %s keeps it as is: one backslash
  { printf '\\\\connect %s\\n%s\\n' "$url" "$begin"; [ -n "$prelude" ] && printf '%s\\n' "$prelude"; printf '%s\\n' "$sql"; printf '\\\\commit\\n'; } > "$d/q.sql"
  set -- -v ON_ERROR_STOP=1 -X -q -w "$fmt" -f "$d/q.sql"
else
  { printf '\\\\connect %s\\n' "$url"; printf '%s\\n' "$sql"; } > "$d/q.sql"
  set -- -X -q -w "$fmt" -f "$d/q.sql"
fi
usql "$@"`;

// [program, args] to run `sql` on connection `c` (its URL already pointing at a tunnel when there is one).
// usql runs a statement read from a file only once it sees its `;`: one is added when the SQL has none.
export const withSemicolon = sql => { const t = String(sql).trimEnd(); return !t || t.endsWith(";") ? t : `${t};`; };
// readOnly: inside a read-only transaction (production on PostgreSQL/MySQL), so the database refuses any write.
// prelude: a statement run first inside that transaction (MySQL's SET SESSION TRANSACTION READ ONLY).
export const queryScript = ({ id, url, sql = "", format = "json", single = false, readOnly = false, prelude = "" }) =>
  ["sh", ["-c", SCRIPT, "sh", id, url, withSemicolon(sql), format === "csv" ? "-C" : "-J", single ? "1" : readOnly ? "ro" : "0", prelude]];

// Stored as base64: the Keychain answers non-ASCII passwords (ñ, emoji) in hex, base64 is always plain ASCII. The query
// script decodes it. UTF-8 bytes, encoded here because the mod's runtime has neither btoa nor Buffer.
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export function base64(text) {
  const bytes = [...unescape(encodeURIComponent(String(text)))].map(c => c.charCodeAt(0));
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b = 0, c = 0] = bytes.slice(i, i + 3), n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=") + (i + 2 < bytes.length ? B64[n & 63] : "=");
  }
  return out;
}
// The line `security -i` reads to store a password (the password never on a command line); on Linux the file holds
// the base64 alone, for secret-tool.
export const keychainAddLine = (id, password) => `add-generic-password -U -s ${SERVICE} -a ${id} -w "${base64(password)}"\n`;
export const secretToolContent = password => base64(password);
// $1: a private folder (700) holding `cmd` (macOS: the line above; Linux: the bare password). Both are removed.
export const KEYCHAIN_STORE = `if command -v security >/dev/null 2>&1; then security -i < "$1/cmd" >/dev/null; s=$?
elif command -v secret-tool >/dev/null 2>&1; then secret-tool store --label="Herdr database $2" service ${SERVICE} account "$2" < "$1/cmd"; s=$?
else echo "no keychain here (macOS Keychain or Linux secret-tool)" >&2; s=1; fi
rm -f "$1/cmd"; rmdir "$1" 2>/dev/null; exit $s`;
// Copies a saved password to another connection id inside the keychain: read and written through a private file
// (macOS) or a pipe (Linux), never as an argument. $1 from id, $2 to id. Nothing to copy is not an error.
const KEYCHAIN_COPY = `umask 077
if command -v security >/dev/null 2>&1; then
  pw=$(security find-generic-password -s ${SERVICE} -a "$1" -w 2>/dev/null) || exit 0
  [ -n "$pw" ] || exit 0
  d=$(mktemp -d "\${TMPDIR:-/tmp}/herdr-db.XXXXXX") || exit 1
  printf 'add-generic-password -U -s ${SERVICE} -a %s -w "%s"\\n' "$2" "$pw" > "$d/cmd"
  security -i < "$d/cmd" >/dev/null; s=$?; rm -f "$d/cmd"; rmdir "$d"; exit $s
elif command -v secret-tool >/dev/null 2>&1; then
  secret-tool lookup service ${SERVICE} account "$1" 2>/dev/null | secret-tool store --label="Herdr database $2" service ${SERVICE} account "$2"
fi`;
export const keychainCopy = (from, to) => ["sh", ["-c", KEYCHAIN_COPY, "sh", from, to]];
export const PRIVATE_DIR = 'umask 077; mktemp -d "${TMPDIR:-/tmp}/herdr-db.XXXXXX"';

// How one query runs. usql switches MySQL/MariaDB sessions to ANSI mode, where "text" is a column name: so there a
// query runs in one transaction (the statements share its connection) that first gives the session back the server's
// own sql_mode, as DBeaver sees it. Production adds a read-only session (readonly.js). `single`: saving edited rows.
export function runPlan(c, single = false) {
  const mysql = c.engine === "mysql";
  const readOnly = !single && readOnlyTx(c);
  const prelude = [mysql ? "SET SESSION sql_mode = @@GLOBAL.sql_mode;" : "", readOnly ? readOnlyPrelude(c) : ""].filter(Boolean).join(" ");
  return { single: single || (mysql && !readOnly), readOnly, prelude };
}
