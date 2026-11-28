// Line-by-line syntax highlighter for the diff. No state across lines, so a string or block comment
// that spans lines is only coloured where the line itself shows it (comment-looking lines count).
// tokenize(text, lang) -> [[class, text], ...]; classes: "", kw, str, num, com, fn, typ, var, op.

const words = (s) => new Set(s.split(/\s+/).filter(Boolean));

const JS = words(`break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await get set null undefined true false`);
const TS = words(`${[...JS].join(" ")} interface type enum implements namespace declare abstract readonly private protected public as is keyof infer satisfies`);
const PHP = words(`abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global if implements include include_once instanceof insteadof interface isset list match namespace new or print private protected public readonly require require_once return static switch throw trait try unset use var while xor yield null true false self parent`);
const PY = words(`and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False self`);
const SH = words(`if then else elif fi for while until do done case esac function in select time return exit local export readonly declare unset break continue`);
const RS = words(`as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while`);
const GO = words(`break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false`);
const JAVA = words(`abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while null true false var record`);
const C = words(`auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while class namespace template typename public private protected virtual new delete using nullptr true false bool this`);
const RB = words(`alias and begin break case class def defined? do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield require require_relative attr_accessor attr_reader attr_writer`);
const SQL = words(`select from where and or not insert into values update set delete create table alter drop index join inner left right outer on group by order having limit offset as distinct union all null is in like between case when then else end primary key foreign references default exists count sum avg min max asc desc`);
const CSS = words(`important inherit initial unset none auto`);
const YAML = words(`true false null yes no on off`);

// lang: keywords, line comment starters, string quotes, flags
const LANGS = {
  js: { kw: JS, line: ["//"], q: "\"'`", block: true },
  ts: { kw: TS, line: ["//"], q: "\"'`", block: true },
  php: { kw: PHP, line: ["//", "#"], q: "\"'`", block: true, dollar: true, ci: true },
  py: { kw: PY, line: ["#"], q: "\"'" },
  sh: { kw: SH, line: ["#"], q: "\"'`", dollar: true },
  rs: { kw: RS, line: ["//"], q: "\"", block: true },
  go: { kw: GO, line: ["//"], q: "\"'`", block: true },
  java: { kw: JAVA, line: ["//"], q: "\"'", block: true },
  c: { kw: C, line: ["//"], q: "\"'", block: true },
  rb: { kw: RB, line: ["#"], q: "\"'" },
  sql: { kw: SQL, line: ["--"], q: "\"'", ci: true },
  css: { kw: CSS, line: [], q: "\"'", block: true, css: true },
  json: { kw: words("true false null"), line: [], q: "\"" , json: true },
  yaml: { kw: YAML, line: ["#"], q: "\"'", yaml: true },
  html: { kw: new Set(), line: [], q: "\"'", html: true },
  md: { kw: new Set(), line: [], q: "", md: true },
};

const EXT = {
  js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "ts", tsx: "ts", mts: "ts", vue: "html", svelte: "html",
  php: "php", phtml: "php", py: "py", sh: "sh", bash: "sh", zsh: "sh", rs: "rs", go: "go", java: "java", kt: "java", cs: "java",
  c: "c", h: "c", cpp: "c", cc: "c", hpp: "c", rb: "rb", sql: "sql", css: "css", scss: "css", less: "css",
  json: "json", jsonc: "json", yml: "yaml", yaml: "yaml", toml: "yaml", html: "html", htm: "html", xml: "html", svg: "html", md: "md", markdown: "md",
};

export function langFor(path) {
  const name = (path ?? "").split("/").pop().toLowerCase();
  if (name === "dockerfile" || name === "makefile") return "sh";
  const ext = name.includes(".") ? name.split(".").pop() : "";
  return EXT[ext] ?? null;
}

const IDENT = /[A-Za-z_$][\w$]*/y;
const NUM = /0x[\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

export function tokenize(text, lang) {
  const L = LANGS[lang];
  if (!L || text.length > 600) return [["", text]];
  const out = [];
  const push = (cls, s) => {
    if (!s) return;
    const last = out[out.length - 1];
    if (last && last[0] === cls) last[1] += s; else out.push([cls, s]);
  };
  const trimmed = text.trimStart();
  if (L.md) {
    if (/^#{1,6}\s/.test(trimmed)) return [["kw", text]];
    if (/^([-*+]|\d+\.)\s/.test(trimmed)) { const i = text.length - trimmed.length; const m = /^([-*+]|\d+\.)\s/.exec(trimmed)[0]; return [["", text.slice(0, i)], ["op", m], ["", trimmed.slice(m.length)]]; }
    if (/^```/.test(trimmed)) return [["com", text]];
    return [["", text]];
  }
  // Lines that read as the inside of a block comment.
  if (L.block && /^(\/\*|\*\/|\*(\s|$))/.test(trimmed)) return [["com", text]];
  if (L.html) return tokenizeMarkup(text);
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    // comments
    if (L.block && c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? n : end + 2;
      push("com", text.slice(i, stop)); i = stop; continue;
    }
    const lc = L.line.find((s) => text.startsWith(s, i));
    if (lc && !(lc === "#" && L.dollar && text[i + 1] === "!" ) && !(lc === "#" && i > 0 && L.sh && /\S/.test(text[i - 1]) && text[i - 1] !== " ")) {
      push("com", text.slice(i)); break;
    }
    // strings
    if (L.q.includes(c)) {
      let j = i + 1;
      while (j < n && text[j] !== c) j += text[j] === "\\" ? 2 : 1;
      const stop = Math.min(n, j + 1);
      const s = text.slice(i, stop);
      // json keys / yaml keys read as properties, not strings
      const isKey = (L.json || L.yaml) && /^\s*:/.test(text.slice(stop));
      push(isKey ? "fn" : "str", s); i = stop; continue;
    }
    // variables
    if (L.dollar && c === "$") {
      const m = /\$\{?[\w]+\}?|\$[@#?!*$-]/y; m.lastIndex = i;
      const r = m.exec(text);
      if (r) { push("var", r[0]); i += r[0].length; continue; }
    }
    // numbers
    if (/\d/.test(c) && (i === 0 || !/[\w$]/.test(text[i - 1]))) {
      NUM.lastIndex = i;
      const r = NUM.exec(text);
      if (r) { push("num", r[0]); i += r[0].length; continue; }
    }
    // css: #hex colors, @rules, properties
    if (L.css) {
      if (c === "#" || c === "@") {
        const m = /[#@][\w-]+/y; m.lastIndex = i; const r = m.exec(text);
        if (r) { push(c === "#" ? "num" : "kw", r[0]); i += r[0].length; continue; }
      }
      const m = /-?[a-zA-Z][\w-]*/y; m.lastIndex = i; const r = m.exec(text);
      if (r) {
        const after = text.slice(i + r[0].length);
        push(/^\s*:/.test(after) && !/^\s*::/.test(after) ? "fn" : L.kw.has(r[0]) ? "kw" : "", r[0]); i += r[0].length; continue;
      }
    }
    // identifiers
    IDENT.lastIndex = i;
    const r = IDENT.exec(text);
    if (r) {
      const w = r[0], after = text[i + w.length];
      const key = L.ci ? w.toLowerCase() : w;
      let cls = "";
      if (L.kw.has(key)) cls = "kw";
      else if (L.yaml && /^\s*:/.test(text.slice(i + w.length))) cls = "fn";
      else if (after === "(") cls = "fn";
      else if (/^[A-Z][\w$]*$/.test(w) && w.length > 1 && !/^[A-Z0-9_]+$/.test(w)) cls = "typ";
      else if (/^[A-Z][A-Z0-9_]+$/.test(w)) cls = "num";
      push(cls, w); i += w.length; continue;
    }
    // operators / punctuation / whitespace
    push(/[=<>!&|+\-*/%?:^~]/.test(c) ? "op" : "", c); i++;
  }
  return out;
}

function tokenizeMarkup(text) {
  const out = [];
  const re = /(<\/?)([\w:-]+)|(\s)([\w:@.-]+)(=)|("[^"]*"|'[^']*')|(\/?>)|(<!--.*?(?:-->|$))/g;
  let last = 0, m;
  const push = (cls, s) => { if (s) out.push([cls, s]); };
  while ((m = re.exec(text))) {
    push("", text.slice(last, m.index));
    if (m[1]) { push("op", m[1]); push("kw", m[2]); }
    else if (m[3] !== undefined) { push("", m[3]); push("fn", m[4]); push("op", m[5]); }
    else if (m[6]) push("str", m[6]);
    else if (m[7]) push("op", m[7]);
    else push("com", m[8]);
    last = m.index + m[0].length;
  }
  push("", text.slice(last));
  return out.length ? out : [["", text]];
}
