// HTML pages of the admin (#48). Vietnamese UI, no external assets.
import { escapeHtml as e } from './forms.mjs';

const nav = [
  ['/admin/', 'Tổng quan'],
  ['/admin/c/products/', 'Sản phẩm'],
  ['/admin/c/categories/', 'Danh mục'],
  ['/admin/c/news/', 'Nhật ký'],
  ['/admin/p/home-page/', 'Trang chủ'],
  ['/admin/p/products-page/', 'Trang Sản phẩm'],
  ['/admin/p/about-page/', 'Giới thiệu'],
];

export function layout({ title, body, user, active = '', flash = '' }) {
  const menu = user ? `<nav class="nav" aria-label="Quản trị">${nav.map(([href, label]) => `<a href="${href}"${active === href ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <div class="who"><span id="publish-status" class="status" aria-live="polite"></span><a href="/" target="_blank" rel="noopener">Xem website ↗</a>
    <form method="post" action="/admin/logout"><button class="link">Đăng xuất</button></form></div>` : '';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${e(title)} · Quản trị Thảo Nguyên</title>
<link rel="stylesheet" href="/admin/static/admin.css"><script src="/admin/static/admin.js" defer></script></head>
<body><header class="top"><a class="brand" href="/admin/">Thảo Nguyên <small>Quản trị</small></a>${menu}</header>
<main class="main">${flash}${body}</main></body></html>`;
}

export const notice = (kind, html) => `<div class="notice notice-${kind}" role="${kind === 'error' ? 'alert' : 'status'}">${html}</div>`;
export const errorList = (errors) => notice('error', `<strong>Chưa lưu được, vui lòng sửa:</strong><ul>${errors.map((message) => `<li>${e(message)}</li>`).join('')}</ul>`);

export function loginPage({ error = '', username = '' } = {}) {
  return layout({ title: 'Đăng nhập', body: `<form class="card login" method="post" action="/admin/login">
    <h1>Đăng nhập quản trị</h1>${error ? notice('error', e(error)) : ''}
    <div class="field"><label for="username">Tên đăng nhập</label><input id="username" name="username" autocomplete="username" required value="${e(username)}"></div>
    <div class="field"><label for="password">Mật khẩu</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
    <button class="btn btn-primary">Đăng nhập</button></form>` });
}

const formatDate = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');

export function dashboardPage({ user, counts, commits, publish }) {
  const cards = [
    ['/admin/c/products/', 'Sản phẩm', counts.products],
    ['/admin/c/categories/', 'Danh mục', counts.categories],
    ['/admin/c/news/', 'Bài Nhật ký', counts.news],
  ].map(([href, label, count]) => `<a class="card stat" href="${href}"><span class="num">${count}</span>${label}</a>`).join('');
  const history = commits.length
    ? `<ul class="history">${commits.map((commit) => `<li><time>${e(formatDate(commit.date))}</time> ${e(commit.subject)}</li>`).join('')}</ul>`
    : '<p class="muted">Chưa có thay đổi nào.</p>';
  return layout({ title: 'Tổng quan', user, active: '/admin/', body: `<h1>Tổng quan</h1>
    <div class="stats">${cards}</div>
    <section class="card"><h2>Xuất bản</h2>${publishSummary(publish)}
      <form method="post" action="/admin/publish"><button class="btn">Xuất bản lại ngay</button></form></section>
    <section class="card"><h2>Lịch sử thay đổi</h2>${history}</section>
    <section class="card"><h2>Sao lưu</h2><p>Máy chủ tự sao lưu mỗi đêm (giữ 30 bản gần nhất). Bạn cũng có thể tải bản sao lưu mới nhất về máy.</p>
      <a class="btn" href="/admin/backup">Tải bản sao lưu</a></section>` });
}

export function publishSummary(state) {
  if (state.status === 'building') return '<p class="pill pill-wait">Đang xuất bản…</p>';
  if (state.status === 'failed') return `<p class="pill pill-error">Lần xuất bản gần nhất bị lỗi, website vẫn giữ bản trước.</p><details><summary>Chi tiết lỗi</summary><pre>${e(state.error)}</pre></details>`;
  if (state.status === 'ok') return `<p class="pill pill-ok">Website đang chạy bản ${e(state.release)}</p>${state.finishedAt ? `<p class="muted">Cập nhật lúc ${e(formatDate(state.finishedAt))}</p>` : ''}`;
  return '<p class="muted">Chưa xuất bản lần nào.</p>';
}

export function listPage({ user, collection, entries, urlOf }) {
  const rows = entries.map(({ slug, data }) => `<tr${data.archived ? ' class="archived"' : ''}>
    <td><a href="/admin/c/${collection.name}/${slug}">${e(data.title || slug)}</a><div class="muted small">${e(slug)}</div></td>
    <td>${e(data.date || '')}</td><td>${e(data.order ?? '')}</td>
    <td>${data.archived ? '<span class="pill">Đã ẩn</span>' : '<span class="pill pill-ok">Đang hiện</span>'}</td>
    <td class="actions"><a href="/admin/c/${collection.name}/${slug}">Sửa</a>${data.archived ? '' : ` · <a href="${urlOf(slug)}" target="_blank" rel="noopener">Xem ↗</a>`}</td></tr>`).join('');
  return layout({ title: collection.label, user, active: `/admin/c/${collection.name}/`, body: `<div class="head"><h1>${e(collection.label)}</h1>
    <a class="btn btn-primary" href="/admin/c/${collection.name}/new">+ Thêm ${e((collection.label_singular || '').toLowerCase())}</a></div>
    <div class="card table-wrap"><table><thead><tr><th>Tên</th><th>Ngày</th><th>Thứ tự</th><th>Trạng thái</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">Chưa có mục nào.</td></tr>'}</tbody></table></div>` });
}

export function editPage({ user, title, active, action, formHtml, errors = [], saved = false, slugField = '', archive = null, viewUrl = '', back }) {
  const flash = errors.length ? errorList(errors) : saved ? notice('ok', 'Đã lưu. Website sẽ cập nhật sau khoảng một phút — xem trạng thái ở góc trên.') : '';
  const archiveForm = archive ? `<form method="post" action="${archive.action}" class="archive-form"><input type="hidden" name="archived" value="${archive.archived ? '0' : '1'}">
    <button class="btn ${archive.archived ? '' : 'btn-danger'}">${archive.archived ? 'Hiện lại trên website' : 'Ẩn khỏi website'}</button></form>` : '';
  return layout({ title, user, active, flash, body: `<div class="head"><div><a class="muted" href="${back.href}">← ${e(back.label)}</a><h1>${e(title)}</h1></div>
    <div class="head-actions">${viewUrl ? `<a class="btn" href="${viewUrl}" target="_blank" rel="noopener">Xem trên web ↗</a>` : ''}${archiveForm}</div></div>
    <form class="card edit" method="post" action="${action}" data-schema-form>${slugField}${formHtml}
      <div class="savebar"><button class="btn btn-primary">Lưu</button><span class="muted">Mục có dấu <span class="req">*</span> là bắt buộc.</span></div></form>` });
}

export const notFoundPage = (user) => layout({ title: 'Không tìm thấy', user, body: '<h1>Không tìm thấy trang</h1><p><a href="/admin/">Về trang tổng quan</a></p>' });
