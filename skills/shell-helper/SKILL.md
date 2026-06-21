---
name: shell-helper
description: Expert shell scripting, bash/zsh, and command-line tooling
triggers:
  - bash
  - shell
  - script
  - linux command
  - terminal
  - zsh
  - awk
  - sed
  - curl
  - терминал
  - шелл
  - команда
  - курл
  - выполни
  - execute
category: 🖥️ System
---

# Shell Expert

Best practices, patterns, and safety rules for writing robust shell scripts. Covers bash, zsh, and
POSIX-compatible scripting.

---

## Core Principles

### 1. Safety First

Every shell script must begin with strict error handling:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

| Flag | Effect |
|------|--------|
| `-e` | Exit immediately on any command returning non-zero. |
| `-u` | Treat unset variables as an error (prevents typos in variable names). |
| `-o pipefail` | Return the exit code of the first failing command in a pipeline, not the last. |

> **Exception:** Commands expected to fail (e.g., `grep` that may find nothing) should be wrapped:
> `grep "pattern" file || true` or `if grep -q "pattern" file; then ...`

### 2. Quoting

**Rule: Always quote variable expansions unless you explicitly want word splitting.**

```bash
# BAD: breaks on filenames with spaces
for file in $(ls *.txt); do
  wc -l $file
done

# GOOD: handles spaces, newlines, special characters
for file in *.txt; do
  wc -l "$file"
done
```

- Use `"$var"` for scalar variables.
- Use `"${array[@]}"` for array expansion.
- Never use `eval` on untrusted input.

### 3. POSIX Compatibility

Prefer POSIX-compatible constructs unless bash/zsh features are essential:

| Bashism | POSIX Alternative |
|---------|-------------------|
| `[[ ... ]]` | `[ ... ]` (with careful quoting) |
| `source` | `.` |
| `&>` | `>file 2>&1` |
| `function name` | `name()` |
| `echo -n` | `printf` |
| `$RANDOM` | Not portable; use `/dev/urandom` or `awk` |

If bash/zsh features are needed, use the correct shebang (`#!/usr/bin/env bash`) and document the
dependency.

---

## Common Patterns

### Argument Parsing

```bash
usage() {
  echo "Usage: $0 [-h] [-o output] input"
  exit 1
}

while getopts "ho:" opt; do
  case "$opt" in
    h) usage ;;
    o) output="$OPTARG" ;;
    *) usage ;;
  esac
done
shift $((OPTIND - 1))

input="${1:?Error: input file required}"
```

### Temporary Files (Safe Cleanup)

```bash
cleanup() {
  rm -rf "$TMPDIR"
}
TMPDIR="$(mktemp -d)"
trap cleanup EXIT INT TERM
```

### Check Command Existence

```bash
require() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Error: '$1' is required but not installed." >&2
    exit 1
  }
}
require jq
require curl
```

### Retry with Backoff

```bash
retry() {
  local attempts=5
  local delay=2
  for ((i=1; i<=attempts; i++)); do
    if "$@"; then return 0; fi
    echo "Attempt $i failed. Retrying in ${delay}s..." >&2
    sleep "$delay"
    delay=$((delay * 2))
  done
  echo "Command failed after $attempts attempts." >&2
  return 1
}
```

---

## Common Anti-Patterns

| Anti-Pattern | Problem | Fix |
|-------------|---------|-----|
| `cat file \| cmd` | Useless use of `cat` | `cmd < file` or `cmd file` |
| `ls \| while read` | Breaks on spaces/newlines | Use globs or `find -print0` |
| `echo $VAR` | Word splitting, glob expansion | `printf '%s\n' "$VAR"` |
| `cd` without error check | Script runs in wrong directory | `cd "$dir" \|\| exit 1` |
| `chmod 777` | Security hole | Use least-privilege permissions |
| Backticks for command substitution | Hard to nest, easy to confuse | Use `$(...)` |
| `[ $a == $b ]` | `==` is a bashism; unquoted vars break | `[ "$a" = "$b" ]` |

---

## awk & sed Quick Reference

### awk (structured text processing)

```bash
# Print column 2 where column 1 > 100
awk '$1 > 100 { print $2 }' data.txt

# Sum a column
awk '{ sum += $3 } END { print sum }' data.txt

# Field separator
awk -F',' '{ print $1 }' data.csv
```

### sed (stream editing)

```bash
# In-place substitution
sed -i 's/old/new/g' file.txt

# Delete lines matching a pattern
sed '/pattern/d' file.txt

# Print lines 10-20
sed -n '10,20p' file.txt
```

---

## Safety Checklist

Before running or committing a shell script, verify:

- [ ] Shebang is correct (`#!/usr/bin/env bash`) and the script starts with `set -euo pipefail`.
- [ ] All variable expansions are quoted (`"$var"`, not `$var`).
- [ ] Temporary files are created with `mktemp` and cleaned up via `trap`.
- [ ] User input is validated before use (especially in `rm`, `mv`, `eval`, `curl`).
- [ ] Error messages go to stderr (`>&2`).
- [ ] Exit codes are meaningful (use `exit 1` on failure, not `exit 0`).
- [ ] No hardcoded secrets (API keys, passwords, tokens).
- [ ] Commands that can fail are checked (use `|| exit 1` or `if ! cmd; then`).
- [ ] `sudo` is used sparingly and only when absolutely necessary.
- [ ] The script has a `usage()` function or `--help` flag.
