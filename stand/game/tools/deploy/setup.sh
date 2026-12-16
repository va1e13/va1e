#!/usr/bin/env bash
# Сервер UWU на свежей Ubuntu (Hetzner Cloud, 09.11.2026). Запуск от root, повторный запуск ничего не ломает:
#   bash setup.sh
# Ставит Node 24 (официальная сборка с nodejs.org — NodeSource может не поддерживать свежую Ubuntu), cloudflared
# (.deb из релизов Cloudflare), ffmpeg и sqlite3; заводит пользователя uwu, папки /opt/uwu/{app,backups},
# файл подкачки 2 ГБ, закрывает все входящие порты, кроме SSH (игра выходит наружу только через туннель Cloudflare),
# ставит службы: игра (uwu.service) и ежедневная копия базы (uwu-backup.timer, 04:00, хранится 14 дней).
# Репозиторий закрытый: у пользователя uwu свой ключ (/opt/uwu/.ssh/id_ed25519) — его добавляют на GitHub как
# deploy key только для чтения, потом код ветки codex/uwu-ui клонируется в /opt/uwu/app, обновление — update.sh.
# Секретов здесь нет: .env и база копируются отдельно (README, «Свой сервер»).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get -yq upgrade
apt-get -yq install git curl ca-certificates sqlite3 ffmpeg ufw unattended-upgrades xz-utils

# файл подкачки — у CPX12 всего 2 ГБ памяти
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Node 24 с проверкой контрольной суммы
if ! /usr/local/bin/node -v 2>/dev/null | grep -q '^v24'; then
  BASE=https://nodejs.org/dist/latest-v24.x
  SUMS=$(curl -fsSL "$BASE/SHASUMS256.txt")
  FILE=$(echo "$SUMS" | grep -oE 'node-v24\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz' | head -1)
  curl -fsSL "$BASE/$FILE" -o "/tmp/$FILE"
  (cd /tmp && echo "$SUMS" | grep " $FILE\$" | sha256sum -c -)
  tar -xJf "/tmp/$FILE" -C /usr/local --strip-components=1
  rm -f "/tmp/$FILE"
fi

# cloudflared
if ! command -v cloudflared >/dev/null; then
  curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb
  dpkg -i /tmp/cloudflared.deb && rm -f /tmp/cloudflared.deb
fi

# пользователь и папки
id uwu >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/uwu --shell /usr/sbin/nologin uwu
mkdir -p /opt/uwu/app /opt/uwu/backups /opt/uwu/.ssh
chown -R uwu:uwu /opt/uwu/app /opt/uwu/backups /opt/uwu/.ssh
chmod 700 /opt/uwu/.ssh
# ключ для GitHub (deploy key, только чтение) и отпечаток github.com
[ -f /opt/uwu/.ssh/id_ed25519 ] || sudo -u uwu ssh-keygen -q -t ed25519 -C "uwu-server-deploy" -N "" -f /opt/uwu/.ssh/id_ed25519
grep -q github.com /opt/uwu/.ssh/known_hosts 2>/dev/null || sudo -u uwu sh -c 'ssh-keyscan -t ed25519 github.com 2>/dev/null >> /opt/uwu/.ssh/known_hosts'

# службы
install -m 644 "$HERE/uwu.service" "$HERE/uwu-backup.service" "$HERE/uwu-backup.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable uwu.service uwu-backup.timer >/dev/null
systemctl start uwu-backup.timer

# входящие — только SSH
ufw allow OpenSSH >/dev/null
ufw --force enable >/dev/null

echo "Готово: node $(/usr/local/bin/node -v), $(cloudflared --version 2>/dev/null | head -1)"
echo "Ключ для GitHub (Settings → Deploy keys, без права записи):"
cat /opt/uwu/.ssh/id_ed25519.pub
