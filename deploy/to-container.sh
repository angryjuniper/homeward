#!/bin/sh
# Installs or updates the home screen in a Proxmox container. Run on the Proxmox host: deploy/to-container.sh 114
# Copies the last commit, plus your own files in tv/logos and artwork. config.json and data/ in the container are kept; config.json must already be there.
set -eu
id=${1:?usage: deploy/to-container.sh <container id>}
cd "$(dirname "$0")/.."
pct exec "$id" -- sh -c 'id homeward >/dev/null 2>&1 || useradd --system --home-dir /opt/homeward --shell /usr/sbin/nologin homeward
  rm -rf /opt/homeward.new && mkdir -p /opt/homeward.new'
git archive HEAD server tv artwork package.json deploy | pct exec "$id" -- tar -x -C /opt/homeward.new
tar -c tv/logos artwork | pct exec "$id" -- tar -x --no-same-owner -C /opt/homeward.new
pct exec "$id" -- sh -c 'set -e
  mkdir -p /opt/homeward/data && cd /opt/homeward
  rm -rf server tv artwork deploy package.json && mv /opt/homeward.new/* . && rmdir /opt/homeward.new
  chown -R root:root server tv artwork deploy package.json && chmod -R a+rX,go-w server tv artwork deploy package.json
  chown -R homeward: data && chmod -R u=rwX,go= data
  install -m 644 deploy/homeward.service /etc/systemd/system/homeward.service
  systemctl daemon-reload && systemctl enable -q homeward && systemctl restart homeward
  sleep 3; systemctl is-active homeward'
