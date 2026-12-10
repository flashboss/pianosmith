#!/bin/sh
# Debian/Ubuntu postinst — restart service and any interactive PianoSmith session.
set -e

service_running=0
gui_running=0

if command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet pianosmith.service 2>/dev/null; then
  service_running=1
fi

for pid in $(pgrep -x pianosmith 2>/dev/null); do
  [ -n "$pid" ] || continue
  if [ -r "/proc/$pid/cgroup" ] && grep -q 'system\.slice' "/proc/$pid/cgroup" 2>/dev/null; then
    continue
  fi
  gui_running=1
  break
done

# Stop interactive / wrapper processes so they cannot keep a stale binary mapped.
pkill -x pianosmith >/dev/null 2>&1 || true
pkill -f '/opt/pianosmith/pianosmith' >/dev/null 2>&1 || true
pkill -f '/usr/bin/pianosmith' >/dev/null 2>&1 || true
sleep 0.4
killall -9 pianosmith >/dev/null 2>&1 || true

if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl enable pianosmith.service >/dev/null 2>&1 || true
  if [ "$service_running" -eq 1 ] || [ "$gui_running" -eq 1 ]; then
    systemctl restart pianosmith.service >/dev/null 2>&1 || systemctl start pianosmith.service >/dev/null 2>&1 || true
  else
    systemctl start pianosmith.service >/dev/null 2>&1 || true
  fi
fi

# Relaunch the desktop wrapper only if a non-systemd (GUI) instance was open.
if [ "$gui_running" -eq 1 ] && [ -x /usr/bin/pianosmith ]; then
  if command -v loginctl >/dev/null 2>&1; then
    for uid in $(loginctl list-users --no-legend 2>/dev/null | awk '{print $1}'); do
      [ -n "$uid" ] || continue
      [ "$uid" -ge 1000 ] 2>/dev/null || continue
      user=$(getent passwd "$uid" | cut -d: -f1)
      [ -n "$user" ] || continue
      if pgrep -u "$uid" -x pianosmith >/dev/null 2>&1; then
        continue
      fi
      if command -v systemd-run >/dev/null 2>&1; then
        systemd-run --quiet --uid="$uid" --setenv=DISPLAY="${DISPLAY:-:0}" \
          /usr/bin/pianosmith >/dev/null 2>&1 || true
      else
        su - "$user" -c 'nohup /usr/bin/pianosmith >/dev/null 2>&1 &' >/dev/null 2>&1 || true
      fi
    done
  fi
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi

exit 0
