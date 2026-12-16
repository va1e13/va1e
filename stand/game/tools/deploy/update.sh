#!/usr/bin/env bash
# Обновить игру на сервере: свежий код ветки codex/uwu-ui с GitHub и перезапуск службы. От root:
#   bash /opt/uwu/app/tools/deploy/update.sh
# .env и data/ (база, аватарки) в git не входят — pull их не трогает.
set -euo pipefail
sudo -u uwu git -C /opt/uwu/app pull --ff-only -q
systemctl restart uwu.service
sleep 2
systemctl is-active --quiet uwu.service && echo "Игра перезапущена: $(sudo -u uwu git -C /opt/uwu/app log --oneline -1)" || { echo "Служба не поднялась:"; journalctl -u uwu.service -n 20 --no-pager; exit 1; }
