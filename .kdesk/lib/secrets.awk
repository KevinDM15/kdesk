# Finds lines that assign a literal secret to a secret-sounding name. Used by
# lib/secrets.sh. Prints "<file> TAB <line> TAB <label>", never the value.
# -v prose=1 also reads free text (the exported notes).

# "" for ordinary names, else "password", "pwd" or "secret".
function secret_class(name,    low) {
  sub(/^[-._]+/, "", name)
  sub(/[-._]+$/, "", name)
  low = tolower(name)
  if (low ~ /(password|passwd|passphrase)$/ || low ~ /[_.-]pwd$/) return "password"
  if (low == "pwd") return "pwd"
  if (low ~ /(secret|token|api[_-]?key|private[_-]?key|access[_-]?key)$/) return "secret"
  if (low ~ /(secret|token)[_-]?(access[_-]?)?key$/) return "secret"
  if (low == "pat" || low ~ /[_.-]pat$/ || name ~ /[a-z0-9]Pat$/) return "secret"
  return ""
}

# True when a value is clearly a reference, a name or a placeholder.
function is_reference(v,    low) {
  if (v ~ /^[$<{%]/ || v ~ /^(\.\/|~\/|cmd:|op:\/\/)/) return 1
  if (index(v, "${") || index(v, "$(") || index(v, "{{")) return 1
  if (v ~ /^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/) return 1
  if (v ~ /^[A-Z0-9]*_[A-Z0-9_]*$/) return 1
  if (v ~ /^(process\.env|import\.meta|vim\.env|os\.environ)/) return 1
  low = tolower(v)
  if (low ~ /your[-_ ]/ || low ~ /changeme/) return 1
  if (low ~ /^(password|passwd|secret|token|api[ _-]?key|pat)$/) return 1
  if (v ~ /^[x*.]+$/) return 1
  return 0
}

function quoted_is_secret(class, v) {
  if (v ~ /^[ \t]*(\.\.|\+|,)/ || is_reference(v)) return 0
  if (class == "pwd") return 0
  if (class == "password") return length(v) >= 6
  # Search patterns and format strings are not tokens.
  if (v ~ /^\^/ || v ~ /[][(){}]/ || v ~ /%[sdw]/) return 0
  return length(v) >= 8 && v !~ /[ \t]/
}

function bare_is_secret(class, v, trailing, code, connection) {
  if (v == "" || tolower(v) ~ /^(nil|null|none|true|false|undefined)$/) return 0
  if (v ~ /^[[$%<{(!&*#~.\/>?|=-]/ || v ~ /[][(){}<>]/) return 0
  if (v ~ /^[A-Za-z_][A-Za-z0-9_]*(\??\.[A-Za-z_][A-Za-z0-9_]*)+$/) return 0
  if (index(v, "::") || index(v, "->") || is_reference(v)) return 0
  if (connection) return length(v) >= 4
  if (class == "pwd" || length(v) < 8 || v !~ /[A-Za-z]/) return 0
  if (v !~ /[0-9]/ && !(class == "password" && v ~ /[!@#%^&*+]/)) return 0
  # A plain identifier in a line of code is a variable.
  if (code && v ~ /^[A-Za-z_][A-Za-z0-9_]*$/) return 0
  return trailing ~ /^($|#|\/\/|--|;|,|"|'|&|\\)/
}

function report(label) { print FILENAME "\t" FNR "\t" label }

# line: whole line; pos: where the name starts; after: the text after the name.
function check_assignment(line, pos, after, class,    a, v, before, quote, body, end,
                          connection, code, trailing, value) {
  a = after
  sub(/^(\\?["'])?]?/, "", a)
  sub(/^\??/, "", a)
  before = substr(line, 1, pos - 1)
  # Connection strings separate their settings with semicolons.
  connection = (a ~ /^=[^ \t=]/ && before ~ /;[ \t]*([A-Za-z]+[ \t]+)?$/)
  sub(/^[ \t]+/, "", a)
  if (a ~ /^(==|=~|::)/ || !match(a, /^(:=|=>|=|:)/)) return
  v = substr(a, RLENGTH + 1)
  sub(/^[ \t]+/, "", v)
  if (a ~ /^=[^ \t;]+;[A-Za-z ]+=/) connection = 1

  # Lua long strings.
  if (v ~ /^\[=*\[/) {
    sub(/^\[=*\[/, "", v)
    if (v == "") { pending = class; return }
    end = index(v, "]")
    if (end) v = substr(v, 1, end - 1)
    if (quoted_is_secret(class, v)) report("assigned secret")
    return
  }

  quote = substr(v, 1, 1)
  body = substr(v, 2)
  if (substr(v, 1, 2) == "\\\"") { quote = "\\\""; body = substr(v, 3) }
  if (quote == "\"" || quote == "'" || quote == "`" || quote == "\\\"") {
    end = index(body, quote)
    if (end && quoted_is_secret(class, substr(body, 1, end - 1))) report("assigned secret")
    return
  }

  if (before ~ /^[ \t]*(export[ \t]+)?$/ && v ~ /^[^ \t]+[ \t]*$/) {
    # NAME=value alone on its line: the value may hold any punctuation.
    value = v
    sub(/[ \t]+$/, "", value)
    if (value ~ /[,;]$/) {
      trailing = substr(value, length(value))
      value = substr(value, 1, length(value) - 1)
    }
    if (connection && match(value, /;/)) value = substr(value, 1, RSTART - 1)
  } else {
    if (match(v, /[ \t;,"'&`|\\]/)) {
      value = substr(v, 1, RSTART - 1)
      trailing = substr(v, RSTART)
      sub(/^[ \t]+/, "", trailing)
    } else value = v
  }
  code = (line ~ /^[ \t]*(const|let|var|local|return|self\.|this\.)/ || trailing ~ /^[,;)]/)
  if (bare_is_secret(class, value, trailing, code, connection)) report("assigned secret")
}

# netrc has no separator: "password value".
function check_netrc(line,    v, sole, inline) {
  if (line ~ /(^|[ \t])(machine|login)([ \t]|$)/) netrc = 1
  if (!match(line, /(^|[ \t])password[ \t]+[^ \t]+/)) return
  v = substr(line, RSTART, RLENGTH)
  sub(/^[ \t]*password[ \t]+/, "", v)
  if (v ~ /^[=:({,[]/ || is_reference(v)) return
  sole = (line ~ /^[ \t]*password[ \t]+[^ \t]+[ \t]*$/)
  inline = (line ~ /(^|[ \t])login[ \t]+[^ \t]+[ \t]+password[ \t]/ ||
            line ~ /(^|[ \t])machine[ \t]+[^ \t]+.*[ \t]password[ \t]/)
  if ((inline || (sole && netrc)) && length(v) >= 4) report("netrc password")
  else if (sole && length(v) >= 6 && v ~ /[0-9!@#$%^&*]/) report("netrc password")
}

function check_prose(line,    low, v) {
  low = tolower(line)
  if (!match(low, /(password|passwd|contraseña|clave|secret|token|api[_ -]?key|(^|[^a-z])pat)[ \t]*[:=][ \t]*[^ \t"\\]+/)) return
  v = substr(line, RSTART, RLENGTH)
  sub(/^[^:=]*[:=][ \t]*/, "", v)
  if (length(v) >= 8 && v ~ /[0-9]/) report("secret written in a note")
}

FNR == 1 { netrc = 0; pending = "" }

{
  line = $0
  sub(/\r$/, "", line)
  if (pending != "") {
    value = line
    end = index(value, "]")
    if (end) value = substr(value, 1, end - 1)
    if (quoted_is_secret(pending, value)) report("assigned secret")
    pending = ""
  }
  # Only the words around a keyword are looked at, so long lines stay cheap.
  low = tolower(line)
  offset = 0
  while (match(substr(low, offset + 1), /pass|pwd|secret|token|key|pat/)) {
    first = offset + RSTART
    last = first + RLENGTH - 1
    while (first > 1 && substr(line, first - 1, 1) ~ /[A-Za-z0-9_.-]/) first--
    while (substr(line, last + 1, 1) ~ /[A-Za-z0-9_.-]/) last++
    offset = last
    class = secret_class(substr(line, first, last - first + 1))
    if (class != "") check_assignment(line, first, substr(line, last + 1), class)
  }
  check_netrc(line)
  if (prose) check_prose(line)
}
