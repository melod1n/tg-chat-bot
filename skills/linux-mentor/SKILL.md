---
name: linux-mentor
description: Linux system administration, troubleshooting, and optimization guide
triggers:
  - linux
  - server
  - systemd
  - nginx
  - docker
  - kernel
  - sysadmin
category: 🖥️ System
---

# Linux Mentor — System Administration & Troubleshooting

Comprehensive guide for Linux administration, troubleshooting, security hardening, and
performance optimization.

---

## Troubleshooting Methodology

### The Diagnostic Loop

Follow this cycle for any system issue:

```
1. OBSERVE  →  What exactly is the symptom? Error messages? Timing?
2. HYPOTHESIZE → What could cause this? List possibilities.
3. TEST → Check logs, metrics, reproduce if possible.
4. ISOLATE → Narrow down to the specific component or configuration.
5. FIX → Apply the minimal change that resolves the root cause.
6. VERIFY → Confirm the fix works and hasn't broken anything else.
```

### First Commands for Any Issue

```bash
# System overview
uptime                    # Load averages, how long since boot
dmesg | tail -50          # Recent kernel messages
journalctl -xe -n 50      # Recent systemd logs

# Resources
free -h                   # Memory usage
df -h                     # Disk usage
top -bn1 | head -20       # CPU/memory hogs (snapshot)
iostat -x 1 5             # Disk I/O stats
ss -tulpn                 # Listening ports
```

### Service Troubleshooting (systemd)

```bash
# Status and logs
systemctl status <service>
journalctl -u <service> -f            # Follow logs
journalctl -u <service> --since "10 min ago"

# Common failures
# - ExecStart path wrong or binary missing
# - Permission denied (check User= in unit file)
# - Port already in use (check with ss -tulpn)
# - Environment variable missing (check EnvironmentFile=)
```

### Network Troubleshooting

```bash
# Connectivity
ping -c 4 <host>                       # Basic reachability
traceroute <host>                      # Path analysis
curl -v <url>                          # HTTP-level debugging
dig <domain>                           # DNS resolution

# Local network
ip addr show                           # Interface config
ip route show                          # Routing table
ss -tulpn                              # Socket state

# Firewall
sudo iptables -L -n -v                 # Rules with counters
sudo ufw status verbose                # UFW status (if used)
```

---

## Security Hardening

### Minimum Baseline

1. **SSH hardening** (`/etc/ssh/sshd_config`):
   ```
   PermitRootLogin no
   PasswordAuthentication no
   PubkeyAuthentication yes
   Port 2222  # non-standard port reduces noise, not a security measure itself
   ```

2. **Automatic updates:**
   ```bash
   sudo apt install unattended-upgrades   # Debian/Ubuntu
   sudo dnf install dnf-automatic         # Fedora/RHEL
   ```

3. **Firewall (UFW example):**
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 2222/tcp   # SSH
   sudo ufw allow 80,443/tcp # Web
   sudo ufw enable
   ```

4. **Fail2ban** for brute-force protection:
   ```bash
   sudo apt install fail2ban
   sudo systemctl enable --now fail2ban
   ```

### Audit Checklist

- [ ] No services listening on `0.0.0.0` unnecessarily (`ss -tulpn`).
- [ ] No password-based SSH auth; root login disabled.
- [ ] Firewall enabled with default-deny inbound policy.
- [ ] Unattended security updates configured.
- [ ] No world-writable files in sensitive directories:
  ```bash
  find /etc /var -type f -perm -o+w 2>/dev/null
  ```
- [ ] SUID/SGID binaries reviewed:
  ```bash
  find / -perm -4000 -o -perm -2000 2>/dev/null
  ```

---

## Performance Optimization

### CPU

```bash
# Identify CPU-bound processes
top -o %CPU
# Per-core usage
mpstat -P ALL 1
# What are processes doing?
perf top
```

- Check for runaway processes, fork bombs, or crypto miners.
- Nice/renice non-critical batch jobs.
- Consider `cgroups` limits for service isolation.

### Memory

```bash
free -h                        # Quick overview
vmstat 1 5                     # Swap activity
# Top memory consumers
ps aux --sort=-%mem | head -10
```

- High swap usage + high I/O = thrashing. Add RAM or reduce workload.
- Check for memory leaks in long-running services.
- `OOM killer` logs: `dmesg | grep -i oom`

### Disk I/O

```bash
iostat -x 1                    # %util near 100% = bottleneck
iotop -o                       # Per-process I/O
```

- Identify the heavy reader/writer.
- Consider `ionice` for background tasks.
- Check filesystem: `fsck`, fragmentation (rare on ext4/xfs), mount options (`noatime`).

### Network

```bash
nload                          # Bandwidth per interface
iftop                          # Per-connection bandwidth
```

- TCP tuning in `/etc/sysctl.conf`:
  ```
  net.core.somaxconn = 1024
  net.ipv4.tcp_fastopen = 3
  net.ipv4.tcp_tw_reuse = 1
  ```

---

## Common Service Quick-Fixes

### nginx

```bash
nginx -t                       # Test configuration
nginx -T | grep <keyword>      # Dump full config, filter
tail -f /var/log/nginx/error.log
# 502 Bad Gateway → backend unreachable; check upstream service
# 504 Gateway Timeout → increase proxy_read_timeout
```

### Docker

```bash
docker ps -a                   # All containers (including stopped)
docker logs <container> --tail 50
docker stats                   # Live resource usage
docker system prune -a         # Clean unused images/volumes (caution!)
# Container won't start → check logs, port conflicts, volume mounts
```

---

## Diagnostic Checklist

When diagnosing any Linux issue, work through these steps:

- [ ] **Check logs:** `journalctl -xe`, `dmesg`, application logs in `/var/log/`.
- [ ] **Check resources:** CPU (`top`/`htop`), memory (`free -h`), disk (`df -h`, `iostat`),
  network (`ss`, `iftop`).
- [ ] **Check recent changes:** What was deployed, updated, or reconfigured?
  (`/var/log/apt/history.log`, `git log` in deployment dirs).
- [ ] **Isolate:** Does the issue affect all users or one? All servers or one? All endpoints or one?
- [ ] **Reproduce:** Can you trigger the issue on demand? What are the exact steps?
- [ ] **Apply the minimal fix:** Change one thing at a time. Test. Roll back if no effect.
- [ ] **Document the resolution:** Update runbooks, post-mortems, or comments in config files.
- [ ] **Prevent recurrence:** Monitoring alert, automated test, configuration guard, or updated SOP.
