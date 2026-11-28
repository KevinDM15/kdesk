// Pull requests of the focused pane's repo, read with the gh CLI. Click a row to open it on GitHub.
import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, panes, focused, exec, theme } from "herdr";

const FILTERS = [
  { id: "open", label: "Open", args: [] },
  { id: "mine", label: "Mine", args: ["--author", "@me"] },
  { id: "review", label: "Review", args: ["--search", "review-requested:@me"] },
];
const FIELDS = "number,title,headRefName,isDraft,reviewDecision,statusCheckRollup,author,updatedAt,url";

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on: space?.machine ?? null };
}

// org/project/repo from an Azure DevOps remote (ssh or https), else null.
function azureOf(url) {
  const m = /^git@ssh\.dev\.azure\.com:v3\/([^/]+)\/([^/]+)\/([^/]+?)(?:\.git)?$/.exec(url)
    ?? /^https:\/\/(?:[^@/]+@)?dev\.azure\.com\/([^/]+)\/([^/]+)\/_git\/([^/]+?)(?:\.git)?$/.exec(url);
  return m ? { org: m[1], project: decodeURIComponent(m[2]), repo: decodeURIComponent(m[3]) } : null;
}

// CI summary from gh's statusCheckRollup: "fail" > "pending" > "pass", or null with no checks.
function ci(rollup) {
  if (!Array.isArray(rollup) || !rollup.length) return null;
  let pending = false;
  for (const c of rollup) {
    const v = (c.conclusion || c.state || "").toUpperCase(), s = (c.status || "").toUpperCase();
    if (["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(v)) return "fail";
    if ((s && s !== "COMPLETED") || v === "PENDING" || v === "EXPECTED" || (!v && !s)) pending = true;
  }
  return pending ? "pending" : "pass";
}

function ago(iso) {
  const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  return `${Math.floor(m / 1440)}d`;
}

export default class Prs extends View {
  init(_props, cx) {
    this.filter = "open"; this.rows = []; this.error = null; this.loading = true; this.cwd = null;
    this.refresh(cx);
    cx.timer.every(60000, cx => this.refresh(cx));
  }

  refresh(cx) {
    const { cwd, on } = location();
    const filter = FILTERS.find(f => f.id === this.filter);
    this.cwd = cwd;
    if (!cwd) { this.error = "No folder"; this.loading = false; cx.notify(); return; }
    const mark = (this.seq = (this.seq ?? 0) + 1);
    cx.spawn(async cx => {
      let rows = [], error = null;
      try {
        const remote = await exec("git", ["remote", "get-url", "origin"], { cwd, on }).catch(() => null);
        const az = azureOf(remote?.code === 0 ? remote.stdout.trim() : "");
        rows = az ? await this.azure(az, filter, cwd, on) : await this.github(filter, cwd, on);
      } catch (e) { error = String(e?.message ?? e).trim().split("\n")[0]; }
      if (mark !== this.seq) return;
      this.loading = false; this.error = error; this.rows = error ? [] : rows;
      cx.notify();
    });
  }

  async github(filter, cwd, on) {
    const r = await exec("gh", ["pr", "list", "--limit", "30", "--json", FIELDS, ...filter.args], { cwd, on, timeout: 30000 }).catch(e => ({ code: 1, stderr: String(e?.message ?? e) }));
    if (r.code !== 0) throw new Error(r.stderr || "gh failed");
    return JSON.parse(r.stdout || "[]").map(pr => ({
      number: pr.number, title: pr.title, branch: pr.headRefName, draft: pr.isDraft, review: pr.reviewDecision,
      ci: ci(pr.statusCheckRollup), author: pr.author?.login ?? "", updatedAt: pr.updatedAt, url: pr.url,
    }));
  }

  // Azure DevOps through the az CLI (needs `az login` and the azure-devops extension).
  async azure({ org, project, repo }, filter, cwd, on) {
    const run = args => exec("az", args, { cwd, on, timeout: 45000 }).catch(e => ({ code: 127, stderr: String(e?.message ?? e) }));
    const extra = [];
    if (filter.id !== "open") {
      if (!this.me) {
        const w = await run(["account", "show", "--query", "user.name", "-o", "tsv"]);
        if (w.code !== 0) throw new Error(w.code === 127 ? "azure-cli (az) is not installed" : (w.stderr || "Run: az login"));
        this.me = w.stdout.trim();
      }
      extra.push(filter.id === "mine" ? "--creator" : "--reviewer", this.me);
    }
    const r = await run(["repos", "pr", "list", "--organization", `https://dev.azure.com/${org}`, "--project", project,
      "--repository", repo, "--status", "active", "--top", "30", "-o", "json", ...extra]);
    if (r.code !== 0) throw new Error(r.code === 127 ? "azure-cli (az) is not installed" : (r.stderr || "az failed").replace(/^ERROR:\s*/, ""));
    return JSON.parse(r.stdout || "[]").map(pr => {
      const votes = (pr.reviewers ?? []).map(v => v.vote ?? 0);
      const review = votes.some(v => v <= -5) ? "CHANGES_REQUESTED" : votes.some(v => v >= 5) ? "APPROVED" : votes.length ? "REVIEW_REQUIRED" : null;
      return {
        number: pr.pullRequestId, title: pr.title, branch: (pr.sourceRefName ?? "").replace(/^refs\/heads\//, ""), draft: pr.isDraft, review,
        ci: pr.mergeStatus === "conflicts" ? "fail" : null, author: pr.createdBy?.displayName ?? "", updatedAt: pr.creationDate,
        url: `${pr.repository?.webUrl ?? `https://dev.azure.com/${org}/${project}/_git/${repo}`}/pullrequest/${pr.pullRequestId}`,
      };
    });
  }

  row(pr, t) {
    const state = pr.ci;
    const dot = { pass: t.ansi2, fail: t.ansi1, pending: t.ansi3 }[state] ?? t.dim;
    const review = { APPROVED: ["approved", t.ansi2], CHANGES_REQUESTED: ["changes", t.ansi1], REVIEW_REQUIRED: ["review", t.ansi3] }[pr.review];
    return v_flex().id(`pr-${pr.number}`).w_full().px(10).py(7).gap(3).border_b(1).border_color(t.border)
      .hover(s => s.bg(t.raised))
      .on_click((_e, cx) => cx.open_url(pr.url))
      .child(h_flex().gap(7).items_center()
        .child(div().size(8).flex_none().rounded(4).bg(dot))
        .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(pr.title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`#${pr.number}`)))
      .child(h_flex().gap(8).pl(15).items_center().text_size(11).text_color(t.muted)
        .child(div().flex_1().min_w(0).truncate().child(pr.branch))
        .when(pr.draft, el => el.child(div().flex_none().text_color(t.dim).child("draft")))
        .when(Boolean(review), el => el.child(div().flex_none().text_color(review[1]).child(review[0])))
        .child(div().flex_none().text_color(t.dim).child(`${pr.author} · ${ago(pr.updatedAt)}`)));
  }

  render(cx) {
    const t = theme();
    const pill = f => div().id(`f-${f.id}`).px(9).py(3).text_size(12).rounded(0)
      .bg(this.filter === f.id ? t.selected : t.surface).text_color(this.filter === f.id ? t.foreground : t.muted)
      .hover(s => s.bg(t.hover))
      .on_click((_e, cx) => { this.filter = f.id; this.loading = true; this.rows = []; cx.notify(); this.refresh(cx); })
      .child(f.label);
    const note = msg => div().p(14).text_size(12).text_color(t.dim).child(msg);
    return v_flex().size_full().bg(t.chrome)
      .child(h_flex().flex_none().px(10).py(8).gap(6).items_center().border_b(1).border_color(t.border)
        .children(FILTERS.map(pill))
        .child(div().flex_1())
        .child(div().id("pr-refresh").px(8).py(3).text_size(12).text_color(t.muted).hover(s => s.text_color(t.foreground))
          .on_click((_e, cx) => { this.loading = true; cx.notify(); this.refresh(cx); }).child("Refresh")))
      .child(this.error ? note(this.error)
        : this.loading && !this.rows.length ? note("Loading…")
        : !this.rows.length ? note("No pull requests")
        : v_flex().id("pr-list").flex_1().min_h(0).overflow_y_scrollbar().children(this.rows.map(pr => this.row(pr, t))));
  }
}
