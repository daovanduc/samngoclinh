#!/usr/bin/env bash
# Sets up (or updates) the self-hosted site on Ubuntu 24.04 (#50). Run as root:
#
#   curl -fsSL https://raw.githubusercontent.com/daovanduc/samngoclinh/prototype/designed-section-editor/deploy/setup.sh | bash -s -- thaonguyensamngoclinh.vn
#
# Safe to run again: it pulls the latest code, keeps content edited in the admin,
# rebuilds the site and restarts the services.
set -euo pipefail

DOMAIN="${1:-${SITE_DOMAIN:-thaonguyensamngoclinh.vn}}"
REPO="${SITE_REPO:-https://github.com/daovanduc/samngoclinh.git}"
BRANCH="${SITE_BRANCH:-prototype/designed-section-editor}"
NODE_VERSION="${NODE_VERSION:-22.23.4}"
ROOT=/srv/samngoclinh
APP="$ROOT/app"
USER_NAME=samngoclinh

say() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Chạy lệnh này bằng tài khoản root."; exit 1; }
[[ "$DOMAIN" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "Tên miền không hợp lệ: $DOMAIN"; exit 1; }

say "Cài gói hệ thống (git, caddy)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git caddy curl xz-utils ca-certificates >/dev/null

say "Cài Node.js $NODE_VERSION (bản chính thức từ nodejs.org, có kiểm tra checksum)"
if [ "$(/usr/local/bin/node --version 2>/dev/null)" != "v$NODE_VERSION" ]; then
  arch=$(uname -m); case "$arch" in x86_64) arch=x64;; aarch64) arch=arm64;; esac
  tarball="node-v$NODE_VERSION-linux-$arch.tar.xz"
  tmp=$(mktemp -d)
  curl -fsSLo "$tmp/$tarball" "https://nodejs.org/dist/v$NODE_VERSION/$tarball"
  curl -fsSLo "$tmp/SHASUMS256.txt" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
  (cd "$tmp" && grep " $tarball\$" SHASUMS256.txt | sha256sum -c -)
  rm -rf /usr/local/lib/nodejs && mkdir -p /usr/local/lib/nodejs
  tar -xJf "$tmp/$tarball" -C /usr/local/lib/nodejs --strip-components=1
  for bin in node npm npx; do ln -sf "/usr/local/lib/nodejs/bin/$bin" "/usr/local/bin/$bin"; done
  rm -rf "$tmp"
fi
node --version

say "Tạo người dùng hệ thống $USER_NAME và thư mục $ROOT"
id "$USER_NAME" >/dev/null 2>&1 || useradd --system --home-dir "$ROOT" --shell /usr/sbin/nologin "$USER_NAME"
mkdir -p "$ROOT"/{state,releases}
chown "$USER_NAME:$USER_NAME" "$ROOT" "$ROOT"/{state,releases}
chmod 755 "$ROOT" "$ROOT/releases"
chmod 700 "$ROOT/state"
as_app() { runuser -u "$USER_NAME" -- env HOME="$ROOT" ASTRO_TELEMETRY_DISABLED=1 "$@"; }
cd "$ROOT"

say "Lấy mã nguồn website ($BRANCH)"
if [ ! -d "$APP/.git" ]; then
  as_app git clone --branch "$BRANCH" "$REPO" "$APP"
else
  # Content saved in the admin is committed locally; merge the latest code on top of it.
  as_app git -C "$APP" -c user.name="Cập nhật mã nguồn" -c user.email=admin@localhost pull --no-rebase --no-edit origin "$BRANCH"
fi

say "Cài thư viện (npm ci)"
(cd "$APP" && as_app npm ci --omit=dev --no-audit --no-fund --loglevel=error)

say "Cấu hình môi trường /etc/samngoclinh.env"
cat > /etc/samngoclinh.env <<ENV
NODE_ENV=production
CMS_ROOT=$APP
CMS_STATE_DIR=$ROOT/state
CMS_RELEASES_DIR=$ROOT/releases
CMS_SITE_ORIGIN=https://$DOMAIN
CMS_HOST=127.0.0.1
CMS_PORT=8787
SITE_URL=https://$DOMAIN
ASTRO_TELEMETRY_DISABLED=1
ENV
chmod 644 /etc/samngoclinh.env

say "Build website (khoảng 1 phút)"
mapfile -t site_env < <(grep -v '^#' /etc/samngoclinh.env)
(cd "$APP" && as_app "${site_env[@]}" node server/cli.mjs publish)

say "Cài lệnh samngoclinh-admin (đặt mật khẩu, sao lưu, xuất bản)"
cat > /usr/local/bin/samngoclinh-admin <<CMD
#!/usr/bin/env bash
# Usage: samngoclinh-admin set-password <name> | backup | publish
cd $APP && exec runuser -u $USER_NAME -- env HOME=$ROOT \$(grep -v '^#' /etc/samngoclinh.env | xargs) /usr/local/bin/node server/cli.mjs "\$@"
CMD
chmod 755 /usr/local/bin/samngoclinh-admin

say "Cài dịch vụ admin và sao lưu hằng đêm"
for unit in samngoclinh-admin.service samngoclinh-backup.service samngoclinh-backup.timer; do
  sed "s#SITE_ROOT#$ROOT#g" "$APP/deploy/$unit" > "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --now samngoclinh-backup.timer >/dev/null
systemctl enable samngoclinh-admin.service >/dev/null
systemctl restart samngoclinh-admin.service

say "Cấu hình Caddy cho $DOMAIN (HTTPS tự động)"
mkdir -p /var/log/caddy && chown caddy:caddy /var/log/caddy
sed -e "s#SITE_DOMAIN#$DOMAIN#g" -e "s#SITE_ROOT#$ROOT#g" "$APP/deploy/Caddyfile" > /etc/caddy/Caddyfile.new
caddy validate --config /etc/caddy/Caddyfile.new --adapter caddyfile >/dev/null
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
systemctl enable caddy >/dev/null
systemctl reload caddy || systemctl restart caddy

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80 >/dev/null; ufw allow 443 >/dev/null; fi

sleep 2
systemctl is-active --quiet samngoclinh-admin.service && admin_state="đang chạy" || admin_state="LỖI — xem: journalctl -u samngoclinh-admin -n 50"
say "Xong!"
cat <<DONE
  Website:     https://$DOMAIN
  Trang admin: https://$DOMAIN/admin/   (dịch vụ admin: $admin_state)

DONE
if [ ! -s "$ROOT/state/users.json" ]; then
  cat <<NEXT
  Bước cuối: tạo tài khoản quản trị (chỉ cần làm một lần):
    samngoclinh-admin set-password admin

NEXT
fi
