# keys.json for Linux: the platform key (`cmd`, the Super key on Linux) becomes Ctrl+Shift, as Linux programs
# use. For each binding with `cmd`, in this order of preference:
#   1. cmd+X  -> ctrl+shift+X   (the other modifiers kept)
#   2. if that is taken, ctrl+alt+shift+X
#   3. if that is taken too, the binding stays on Super
# Taken: another binding of the same section, and for every other section the terminal's bindings too (a
# terminal with focus gets its keys first: Ctrl+Shift+C must stay copy). Bindings with fewer modifiers choose
# first, so cmd+D gets Ctrl+Shift+D and cmd+shift+D moves on. Everything else is copied as it is.

def parse: capture("^(?<m>((cmd|ctrl|alt|shift|fn|super|win)-)*)(?<k>.+)$")
  | { mods: (.m | split("-") | map(select(. != ""))), key: .k };

def canon($mods; $key): ([("ctrl", "alt", "shift", "fn") as $o | select($mods | index($o)) | $o] + [$key]) | join("-");

def canonical: parse | canon(.mods; .key);

def convert($reserved):
  to_entries as $entries
  | ([$entries[] | select(.key | parse | .mods | index("cmd") | not)]) as $plain
  | reduce ([$entries[] | (.key | parse) as $p | select($p.mods | index("cmd")) | . + { p: $p }]
            | sort_by(.p.mods | length))[] as $b
      ({ out: ($plain | from_entries), taken: ([$plain[].key | canonical] + $reserved) };
       ($b.p.mods - ["cmd"]) as $rest
       | ([canon($rest + ["ctrl", "shift"]; $b.p.key), canon($rest + ["ctrl", "alt", "shift"]; $b.p.key)]
          | map(select(. as $c | $c != $b.key)) ) as $candidates
       | . as $state
       | ([$candidates[] | select(. as $c | $state.taken | index([$c]) | not)] | .[0]) as $to
       | if $to then .out[$to] = $b.value | .taken += [$to]
         else .out[$b.key] = $b.value end)
  | .out;

(.terminal // null) as $terminal
| (if $terminal then ($terminal | convert([])) else null end) as $t
| ([($t // {}) | keys[] | canonical]) as $reserved
| with_entries(
    if .key == "terminal" and $t then .value = $t
    elif (.value | type) == "object" then .value |= convert($reserved)
    else . end)
