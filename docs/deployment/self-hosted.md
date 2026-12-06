# Self-hosted deployment (one VPS)

The site and its admin run on one VPS the owner rents (#46). Nothing at runtime depends on GitHub, Cloudflare, Decap or Google Fonts. The only outside providers are the VPS host, the domain registrar and Let's Encrypt (HTTPS certificates, renewed automatically by Caddy).

```
visitor ──HTTPS──▶ Caddy ──┬─ /admin/*  ──▶ admin (Node, 127.0.0.1:8787, systemd: samngoclinh-admin)
                           └─ everything else ─▶ /srv/samngoclinh/releases/current (static files)
```

| Path on the VPS | What it holds |
|---|---|
| `/srv/samngoclinh/app` | Git working copy. The admin edits `src/data` and `public/assets/images/uploads` here and commits each save locally. |
| `/srv/samngoclinh/releases/<timestamp>` | Built sites. `current` is a symlink to the live one; the 5 newest are kept. |
| `/srv/samngoclinh/state/users.json` | Owner account (scrypt hash). Readable only by the `samngoclinh` user. |
| `/srv/samngoclinh/state/backups` | Nightly backups (02:30, 30 kept): content, uploads and a git bundle of the full history. |
| `/etc/samngoclinh.env` | Settings for the admin (domain, paths). |
| `/etc/caddy/Caddyfile` | Generated from `deploy/Caddyfile`. |

## Owner steps before setup

1. Rent a VPS with Ubuntu 24.04 (2 vCPU, 2–4 GB RAM, 20 GB+ disk is plenty) and log in as `root` with an SSH key.
2. Register the domain and add DNS records at the registrar: `A @ → <VPS IP>` and `A www → <VPS IP>`.
3. Open ports 22, 80 and 443 in the firewall (`ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable`).

## Setup (and later updates)

Run as root on the VPS:

```bash
curl -fsSL https://raw.githubusercontent.com/daovanduc/samngoclinh/prototype/designed-section-editor/deploy/setup.sh | bash -s -- thaonguyensamngoclinh.vn
```

The script installs git and Caddy from Ubuntu, Node.js from nodejs.org (checksum verified), creates the `samngoclinh` system user, clones the repository, runs `npm ci`, builds the first release, installs the systemd units (`samngoclinh-admin.service`, `samngoclinh-backup.timer`) and the Caddy config, and reloads Caddy. HTTPS is issued on the first request once DNS points at the VPS.

Create the owner account once (asks for the password twice; at least 10 characters):

```bash
samngoclinh-admin set-password admin
```

Run the same command to reset a forgotten password. Then sign in at `https://<domain>/admin/`.

**Updating the code:** run the setup command again. It pulls the latest code from the branch and merges it with the content commits made in the admin, reinstalls dependencies, rebuilds and restarts the admin. Content edited in the admin lives only on the VPS (and in its backups); it is not pushed to GitHub. If developers also change files under `src/data` on GitHub, the pull can conflict. Resolve it in `/srv/samngoclinh/app` as the `samngoclinh` user.

## How saving works

1. The admin builds JSON from the form (fields, hints and section types come from `cms/schema.yml`).
2. The whole content set, with the change applied, is checked by `scripts/validate-content.js`. Errors are shown in Vietnamese and nothing is written.
3. The file is written atomically and committed to the local git history.
4. A build runs (`astro build` into a new release directory, then `scripts/optimize-images.js`). On success `current` is switched atomically; on failure the live site stays unchanged and the error is shown on the admin dashboard. One build runs at a time; saves during a build trigger one more build.

Images uploaded in the admin are rotated, resized to at most 2000 px and stored in `public/assets/images/uploads`.

## Operations

| Task | Command |
|---|---|
| Admin status / logs | `systemctl status samngoclinh-admin` · `journalctl -u samngoclinh-admin -n 100` |
| Rebuild and publish now | `samngoclinh-admin publish` (or **Xuất bản lại ngay** on the dashboard) |
| Backup now | `samngoclinh-admin backup` (or **Tải bản sao lưu** on the dashboard) |
| Caddy logs | `journalctl -u caddy -n 100` · `/var/log/caddy/samngoclinh.log` |
| Roll back the site | `ln -sfn <older-release> /srv/samngoclinh/releases/current` (folder names are timestamps) |
| Undo a content change | `cd /srv/samngoclinh/app && runuser -u samngoclinh -- git -c user.name=admin -c user.email=admin@localhost revert <hash>` then `samngoclinh-admin publish` |

**Restoring a backup on a new VPS:** run the setup script, then stop the admin (`systemctl stop samngoclinh-admin`), extract the backup and replace `src/data` and `public/assets/images/uploads` in `/srv/samngoclinh/app` (or clone from `repo.bundle` to get the full history), `chown -R samngoclinh: /srv/samngoclinh/app`, start the admin and run `samngoclinh-admin publish`.

Copy backups off the server from time to time (download from the dashboard or `scp root@<ip>:/srv/samngoclinh/state/backups/*.tar.gz .`).

## Security notes

- The admin listens on 127.0.0.1 only; Caddy is the only public entry point.
- Sign-in is throttled (5 failures per IP per 15 minutes); sessions are httpOnly, Secure, SameSite=Strict cookies that expire after 12 hours; every POST must come from the site's own origin.
- The admin service runs as an unprivileged user with systemd hardening and can write only `/srv/samngoclinh`.
- Keep Ubuntu updated (`unattended-upgrades` installs security updates automatically) and use SSH keys.
