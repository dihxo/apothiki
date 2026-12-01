#!/bin/bash
# Αποθήκη: δεύτερη (ανεξάρτητη) εγκατάσταση στον ίδιο server, με δικά της δεδομένα,
# χρήστες, λογότυπο και χρώματα. Χρήση (ως root):
#   curl -fsSL https://github.com/dihxo/apothiki/raw/main/site.sh | bash -s <όνομα> <θύρα> <χρήστης>
#   π.χ.  ... | bash -s proav 8081 Proav
# Παίρνει ΑΝΤΙΓΡΑΦΟ του προγράμματος όπως είναι σήμερα: οι μελλοντικές ενημερώσεις της κύριας
# εγκατάστασης ΔΕΝ περνάνε σε αυτήν. Ξανατρέχοντάς το ενημερώνει μόνο λογότυπο/χρώματα
# (το πρόγραμμα αντιγράφεται μόνο την πρώτη φορά· με UPDATE=1 αντιγράφεται ξανά).
set -e
SITE="${1:?όνομα}"; PORT="${2:-8081}"; USR="${3:-admin}"
REPO=https://github.com/dihxo/apothiki/raw/main
DATA=/var/lib/apothiki-$SITE
[ -x /opt/apothiki/apothiki ] || { echo "Δεν βρέθηκε η κύρια εγκατάσταση (/opt/apothiki)"; exit 1; }

BIN=/opt/apothiki-site-$SITE/apothiki
mkdir -p /opt/apothiki-site-$SITE
if [ ! -x "$BIN" ] || [ "${UPDATE:-0}" = 1 ]; then install -m 0755 /opt/apothiki/apothiki "$BIN"; fi
mkdir -p "$DATA/brand"
for f in name.txt brand.css logo.png logo-dark.png icon.png apple-touch-icon.png icon-192.png icon-512.png icon-maskable.png manifest.json; do
  curl -fsSL -o "$DATA/brand/$f.tmp" "$REPO/brands/$SITE/$f?t=$(date +%s)" 2>/dev/null && mv "$DATA/brand/$f.tmp" "$DATA/brand/$f" || rm -f "$DATA/brand/$f.tmp"
done
# εικόνες που κατεβαίνουν απευθείας από άλλη διεύθυνση (brands/<όνομα>/fetch.txt: "αρχείο URL" ανά γραμμή)
if curl -fsSL -o /tmp/apothiki-fetch.txt "$REPO/brands/$SITE/fetch.txt?t=$(date +%s)" 2>/dev/null; then
  while read -r f u; do [ -n "$f" ] && [ -n "$u" ] && curl -fsSL -o "$DATA/brand/$f" "$u" || true; done < /tmp/apothiki-fetch.txt
  rm -f /tmp/apothiki-fetch.txt
fi
# χωρίς βοηθό AI (brands/<όνομα>/noai)
if curl -fsS -o /dev/null "$REPO/brands/$SITE/noai?t=$(date +%s)" 2>/dev/null; then touch "$DATA/brand/noai"; fi
chown -R apothiki:apothiki "$DATA" 2>/dev/null || true

cat > /etc/systemd/system/apothiki-site-$SITE.service <<EOF
[Unit]
Description=Apothiki ($SITE)
After=network.target
[Service]
User=apothiki
ExecStart=$BIN
Environment=WH_DATA=$DATA
Environment=WH_NO_BROWSER=1
Environment=WH_BIND=127.0.0.1
Environment=WH_PORT=$PORT
Environment=WH_HTTPS_PORT=0
Environment=WH_INIT_USER=$USR
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
EOF
IP=$(curl -fsS4 https://api.ipify.org || hostname -I | awk '{print $1}')
H="$SITE.${IP//./-}.sslip.io"
if ! grep -q "^$H " /etc/caddy/Caddyfile; then
  printf '\n%s {\n  encode gzip\n  reverse_proxy 127.0.0.1:%s\n}\n' "$H" "$PORT" >> /etc/caddy/Caddyfile
fi
systemctl daemon-reload
systemctl enable apothiki-site-$SITE >/dev/null 2>&1
systemctl restart apothiki-site-$SITE
systemctl reload caddy || systemctl restart caddy
sleep 2
echo
echo "=== ΕΤΟΙΜΟ ==="
echo "Διεύθυνση:  https://$H"
echo "Χρήστης:    $USR   (πρώτος κωδικός: admin — ζητείται αλλαγή στην πρώτη σύνδεση)"
