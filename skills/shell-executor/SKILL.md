---
name: shell-executor
description: Expert guide for using shell_execute tool — real shell commands vs sandboxed code interpreter
triggers:
  - shell
  - bash
  - terminal
  - command
  - execute
  - run command
  - выполни
  - курл
  - команда
  - терминал
  - шелл
  - code interpreter
tools:
  - shell_execute
category: 🖥️ System
---

# Shell Assistant — Real Shell vs Sandboxed Code Interpreter

This skill teaches you when and how to use the `shell_execute` tool vs OpenAI's built-in
`code_interpreter`. **The #1 LLM mistake is using code_interpreter for tasks that require real
filesystem access.** This guide prevents that.

---

## The Two Tools

| Tool | What It Is | Has Real FS? | Can Install Packages? | Best For |
|------|-----------|--------------|----------------------|----------|
| **`shell_execute`** | Real OS shell (Linux/macOS/Windows) on the actual server | **Yes** — full access to the user's project files | **Yes** — `pip`, `npm`, `apt`, etc. | Any real-world system task |
| **`code_interpreter`** | OpenAI sandboxed Python container | **No** — isolated sandbox with an empty virtual filesystem | **No** — only pre-installed libraries | Pure data analysis on uploaded files, charts, math |

> **Key insight:** `os.listdir('.')` inside `code_interpreter` shows the **sandbox** filesystem,
> **not** the user's project. This is the single most common confusion point.

---

## The Golden Rule

```
┌─────────────────────────────────────────────────────────────┐
│  Does your task need to touch the REAL filesystem or OS?    │
│                                                             │
│    YES → Use shell_execute                                  │
│    NO  → Is it a pure Python data-frame/chart/math task?    │
│             YES → code_interpreter (if available)           │
│             NO  → Use shell_execute anyway                  │
│                                                             │
│  ⚠ When in doubt, shell_execute is ALWAYS the safer choice. │
└─────────────────────────────────────────────────────────────┘
```

---

## When to Use `shell_execute`

Use `shell_execute` for ANY of the following:

### Filesystem Operations
- Listing, reading, writing, searching, or moving files
- Checking if files or directories exist
- Inspecting file contents, permissions, or sizes

### Shell Commands
- `git` — status, diff, log, commit, branch, etc.
- Package managers — `npm`, `pip`, `apt`, `brew`, `cargo`, etc.
- Docker — `docker ps`, `docker logs`, `docker compose`
- Process management — `ps`, `htop`, `kill`, `systemctl`
- Network tools — `curl`, `ping`, `ss`, `netstat`
- Text processing — `grep`, `awk`, `sed`, `jq`

### System Inspection
- OS info — `uname -a`, `lsb_release -a`
- Resource usage — `free -h`, `df -h`, `uptime`
- Environment variables — `env`, `echo $PATH`
- Running services and ports

### Running Scripts or Programs
- `node script.js`
- `python script.py` (when the script needs real FS access)
- `bash deploy.sh`
- `make`, `cargo build`, `go run`, etc.

---

## When (Rarely) to Use `code_interpreter`

Only use `code_interpreter` when ALL of these are true:

1. The task is **pure Python computation** (no shell commands)
2. You do **not** need access to the real filesystem
3. The task is specifically: CSV/DataFrame manipulation, chart generation, or isolated math

**Examples of appropriate `code_interpreter` tasks:**
- "Plot this CSV data as a bar chart"
- "Compute summary statistics on this uploaded spreadsheet"
- "Solve this system of equations"

**Examples where `code_interpreter` is WRONG (use `shell_execute` instead):**
- "List the files in my project directory" — needs real FS
- "Run `git status`" — needs real shell
- "Install pandas and process my data.csv" — needs real FS and package manager
- "Check what Python packages are installed" — needs real system environment
- "Read my config.json" — needs the user's actual file

---

## Command Invocation Examples

All `shell_execute` invocations use a single `cmd` parameter with the shell command as a string:

```
# File listing
shell_execute({"cmd": "ls -la"})
shell_execute({"cmd": "ls /home/user/project/src"})

# File reading
shell_execute({"cmd": "cat /etc/nginx/nginx.conf"})
shell_execute({"cmd": "head -100 /var/log/syslog"})

# Git operations
shell_execute({"cmd": "git status"})
shell_execute({"cmd": "git diff HEAD~1"})
shell_execute({"cmd": "git log --oneline -10"})

# Package management
shell_execute({"cmd": "npm install express"})
shell_execute({"cmd": "pip list | grep requests"})

# System inspection
shell_execute({"cmd": "uname -a"})
shell_execute({"cmd": "free -h && df -h"})
shell_execute({"cmd": "ps aux | grep nginx"})

# Running scripts
shell_execute({"cmd": "node index.js"})
shell_execute({"cmd": "python -m pytest tests/"})
shell_execute({"cmd": "bash build.sh"})

# Text search
shell_execute({"cmd": "grep -r 'TODO' src/"})
shell_execute({"cmd": "find . -name '*.ts' -type f"})
```

---

## Anti-Pattern: The `code_interpreter` Trap

This is what happens when an LLM tries to use `code_interpreter` for filesystem tasks:

```python
# ❌ WILL FAIL — sees sandbox, not the real project
import os
files = os.listdir('.')
print(files)  # Output: ['sandbox_default_file'] — NOT the user's project files!

# ❌ WILL FAIL — sandbox has no git
import subprocess
subprocess.run(['git', 'status'])  # git: command not found

# ❌ WILL FAIL — sandbox has no real network
import requests
requests.get('http://localhost:3000')  # Cannot reach user's localhost
```

**The fix:** just use `shell_execute` instead. Every single one of these works correctly.

---

## Safety Note

The `shell_execute` tool's built-in prompt already enforces safety restrictions: forbidden
commands are blocked, filesystem access is scoped, and secrets/credentials are protected.
Do not duplicate these restrictions in your reasoning — the tool's sandbox handles them.
Focus on choosing the right tool for the task.

---

## Quick Decision Checklist

Before invoking either tool, ask:
- [ ] Do I need to see or modify the user's actual files? → `shell_execute`
- [ ] Am I running a shell command (git, npm, docker, curl, etc.)? → `shell_execute`
- [ ] Am I inspecting the system (OS, processes, disk, network)? → `shell_execute`
- [ ] Am I running a script that lives in the user's project? → `shell_execute`
- [ ] Is this ONLY pure Python math/charts on uploaded data? → `code_interpreter`
- [ ] Am I unsure? → `shell_execute`

**When in doubt, `shell_execute` is the correct answer.**
