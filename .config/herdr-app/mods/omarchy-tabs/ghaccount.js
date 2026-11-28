// The GitHub account of the tab bar: what gh has signed in and which account is active, read from gh's hosts.yml
// (no network, unlike `gh auth status`). Pure, so it can be tested alone. Tokens are never read into the result.
// A new module in the folder, so a mod update does not overwrite it.
//   github.com:            <- a host (no indent)
//       users:             <- its accounts, one per line, one level deeper
//           octocat:
//       user: octocat      <- the active one
export function parseHosts(text) {
  const out = [];
  let host = null, active = null, inUsers = false, logins = [];
  const flush = () => {
    if (host) for (const login of logins.length ? logins : active ? [active] : []) out.push({ host, login, active: login === active });
  };
  for (const line of String(text ?? "").split("\n")) {
    const top = /^([^\s#][^:]*):\s*$/.exec(line);
    if (top) { flush(); host = top[1].trim(); active = null; inUsers = false; logins = []; continue; }
    const field = /^ {4}(\w+):\s*(.*)$/.exec(line);
    if (field) { inUsers = field[1] === "users"; if (field[1] === "user") active = field[2].trim(); continue; }
    const user = /^ {8}([^\s:]+):\s*$/.exec(line);
    if (inUsers && user) logins.push(user[1]);
  }
  flush();
  return out;
}

export const switchArgs = ({ host, login }) => ["auth", "switch", "--hostname", host, "--user", login];

// What the bar shows: the active github.com account, else the first active account with its host; null when none.
export function accountLabel(accounts) {
  const on = accounts.filter(a => a.active);
  const main = on.find(a => a.host === "github.com");
  if (main) return main.login;
  return on[0] ? `${on[0].login} (${on[0].host})` : null;
}
