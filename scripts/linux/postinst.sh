#!/bin/sh
# Debian postinst — enable and start the systemd service.
set -e

if command -v systemctl >/dev/null 2>&1; then
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl enable pianosmith.service >/dev/null 2>&1 || true
  if systemctl is-active --quiet pianosmith.service 2>/dev/null; then
    systemctl restart pianosmith.service >/dev/null 2>&1 || true
  else
    systemctl start pianosmith.service >/dev/null 2>&1 || true
  fi
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi

exit 0
