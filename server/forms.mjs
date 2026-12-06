// Schema-driven forms (#48): renders cms/schema.yml fields as HTML and turns the
// submitted form back into JSON with the same shape as the content files.
//
// Every input carries `data-key` (its field name relative to its parent). Lists render
// items as `.item` elements; admin.js recomputes full `name` attributes ("blocks.2.body")
// from the DOM before submit, so items can be added, removed and reordered client-side.
import { isRequired } from './schema.mjs';

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const attr = escapeHtml;

function hint(field) {
  const parts = [];
  if (field.hint) parts.push(escapeHtml(field.hint));
  if (field.widget === 'markdown') parts.push('Hỗ trợ Markdown: **in đậm**, - gạch đầu dòng, dòng trống để tách đoạn.');
  return parts.length ? `<p class="hint">${parts.join(' ')}</p>` : '';
}

const labelText = (field) => `${escapeHtml(field.label || field.name)}${isRequired(field) && !['boolean', 'list'].includes(field.widget) ? ' <span class="req" title="Bắt buộc">*</span>' : ''}`;

function relationOptions(field, value, ctx) {
  const options = ctx.relations?.[field.collection] ?? [];
  const known = new Set(options.map((option) => option.value));
  const extra = value && !known.has(value) ? [{ value, label: `${value} (không tìm thấy)` }] : [];
  return [{ value: '', label: '— Chọn —' }, ...options, ...extra]
    .map((option) => `<option value="${attr(option.value)}"${option.value === value ? ' selected' : ''}>${escapeHtml(option.label)}</option>`).join('');
}

/** One input for a scalar widget. `key` is the relative name; `name` the full initial name. */
function scalarInput(field, value, name, ctx) {
  const common = `data-key="${attr(field.name)}" name="${attr(name)}" id="${attr(name)}"`;
  switch (field.widget) {
    case 'text': return `<textarea ${common} rows="4">${escapeHtml(value)}</textarea>`;
    case 'markdown': return `<textarea ${common} rows="8">${escapeHtml(value)}</textarea>`;
    case 'number': return `<input type="number" step="1"${field.min !== undefined ? ` min="${attr(field.min)}"` : ''} ${common} value="${attr(value ?? field.default ?? '')}">`;
    case 'datetime': return `<input type="date" ${common} value="${attr(value)}">`;
    case 'boolean': return `<input type="hidden" data-key="${attr(field.name)}" name="${attr(name)}" value="0"><input type="checkbox" ${common} value="1"${value ? ' checked' : ''}>`;
    case 'select': return `<select ${common}>${(field.options || []).map((option) => {
      const optionValue = typeof option === 'object' ? option.value : option;
      const optionLabel = typeof option === 'object' ? option.label : option;
      return `<option value="${attr(optionValue)}"${String(value ?? field.default ?? '') === String(optionValue) ? ' selected' : ''}>${escapeHtml(optionLabel)}</option>`;
    }).join('')}</select>`;
    case 'image': return `<div class="image-field"><img class="thumb" alt="" src="${value ? attr(`/admin/media${value}`) : ''}"${value ? '' : ' hidden'}>
      <div class="image-controls"><input type="text" ${common} value="${attr(value)}" placeholder="/assets/images/...">
      <label class="btn btn-small upload">Tải ảnh lên<input type="file" accept="image/jpeg,image/png,image/webp" data-upload hidden></label></div></div>`;
    case 'relation': return `<select ${common}>${relationOptions(field, value, ctx)}</select>`;
    default: return `<input type="text" ${common} value="${attr(value)}">`;
  }
}

function renderField(field, value, prefix, ctx) {
  const name = prefix ? `${prefix}.${field.name}` : field.name;
  if (field.widget === 'object') {
    return `<fieldset class="object" data-object="${attr(field.name)}"><legend>${escapeHtml(field.label)}</legend>${renderFields(field.fields, value, name, ctx)}</fieldset>`;
  }
  if (field.widget === 'list' || (field.widget === 'relation' && field.multiple)) return renderList(field, value, name, ctx);
  if (field.widget === 'boolean') {
    return `<div class="field field-boolean"><label>${scalarInput(field, value, name, ctx)} ${escapeHtml(field.label)}</label>${hint(field)}</div>`;
  }
  return `<div class="field"><label for="${attr(name)}">${labelText(field)}</label>${scalarInput(field, value, name, ctx)}${hint(field)}</div>`;
}

/** Renders fields; a missing `value` means a new object, so schema defaults are filled in. */
export function renderFields(fields, value, prefix, ctx) {
  const fresh = value == null;
  return (fields || []).map((field) => renderField(field, fresh ? field.default : value[field.name], prefix, ctx)).join('\n');
}

const itemControls = `<div class="item-controls"><button type="button" class="btn-icon" data-move="up" title="Lên trên" aria-label="Lên trên">↑</button><button type="button" class="btn-icon" data-move="down" title="Xuống dưới" aria-label="Xuống dưới">↓</button><button type="button" class="btn-icon danger" data-remove title="Xoá" aria-label="Xoá">✕</button></div>`;

/** Kind of list: plain strings, relation values, objects with fields, or typed objects. */
function listKind(field) {
  if (field.widget === 'relation') return 'relation';
  if (field.types) return 'typed';
  if (field.fields) return 'fields';
  return 'strings';
}

function renderItem(field, item, name, ctx, type) {
  const kind = listKind(field);
  let body;
  let title = '';
  if (kind === 'strings') body = `<input type="text" data-key="" name="${attr(name)}" value="${attr(item)}" aria-label="${attr(field.label)}">`;
  else if (kind === 'relation') body = `<select data-key="" name="${attr(name)}" aria-label="${attr(field.label)}">${relationOptions(field, item, ctx)}</select>`;
  else if (kind === 'fields') body = renderFields(field.fields, item, name, ctx);
  else {
    title = `<strong class="item-type">${escapeHtml(type.label)}</strong>`;
    body = `<input type="hidden" data-key="type" name="${attr(`${name}.type`)}" value="${attr(type.name)}">${renderFields(type.fields, item, name, ctx)}`;
  }
  return `<div class="item item-${kind}">${title}${itemControls}<div class="item-body">${body}</div></div>`;
}

function renderList(field, value, name, ctx) {
  const items = Array.isArray(value) ? value : [];
  const kind = listKind(field);
  const rendered = items.map((item, index) => {
    const type = kind === 'typed' ? field.types.find((candidate) => candidate.name === item?.type) : null;
    if (kind === 'typed' && !type) return `<div class="item"><p class="error">Loại “${escapeHtml(item?.type)}” không được hỗ trợ, mục này sẽ bị bỏ khi lưu.</p></div>`;
    return renderItem(field, item, `${name}.${index}`, ctx, type);
  }).join('\n');
  const templates = kind === 'typed'
    ? field.types.map((type) => `<template data-template="${attr(type.name)}">${renderItem(field, null, `${name}.__new__`, ctx, type)}</template>`).join('')
    : `<template data-template="">${renderItem(field, kind === 'strings' || kind === 'relation' ? '' : null, `${name}.__new__`, ctx)}</template>`;
  const buttons = kind === 'typed'
    ? field.types.map((type) => `<button type="button" class="btn btn-small" data-add="${attr(type.name)}">+ ${escapeHtml(type.label)}</button>`).join(' ')
    : `<button type="button" class="btn btn-small" data-add="">+ Thêm ${escapeHtml((field.label_singular || field.label || '').toLowerCase())}</button>`;
  return `<fieldset class="list" data-list="${attr(field.name)}" data-kind="${kind}">
    <legend>${escapeHtml(field.label)}${field.min ? ` <span class="req" title="Bắt buộc">*</span>` : ''}</legend>${hint(field)}
    <input type="hidden" data-key="${attr(field.name)}" data-list-marker name="${attr(`${name}.__list`)}" value="1">
    <div class="items">${rendered}</div>${templates}<div class="list-add">${buttons}</div></fieldset>`;
}

// ---------- Parsing ----------

/** Builds a nested object from flat names like "sections.0.slides.1.image". */
export function unflatten(params) {
  const root = {};
  for (const [name, value] of params) {
    const parts = name.split('.');
    let node = root;
    parts.forEach((part, index) => {
      if (index === parts.length - 1) node[part] = value; // the last value wins (checkbox after hidden "0")
      else {
        if (typeof node[part] !== 'object' || node[part] === null) node[part] = {};
        node = node[part];
      }
    });
  }
  return root;
}

const indexed = (raw) => (raw && typeof raw === 'object'
  ? Object.keys(raw).filter((key) => /^\d+$/.test(key)).sort((a, b) => Number(a) - Number(b)).map((key) => raw[key])
  : []);
const clean = (value) => (typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '');

function parseField(field, raw, previous) {
  if (field.widget === 'object') return parseFields(field.fields, raw || {}, previous || {});
  if (field.widget === 'list' || (field.widget === 'relation' && field.multiple)) {
    const kind = listKind(field);
    const items = indexed(raw);
    if (kind === 'strings' || kind === 'relation') {
      const values = items.map(clean).filter(Boolean);
      return kind === 'relation' ? [...new Set(values)] : values;
    }
    const previousItems = Array.isArray(previous) ? previous : [];
    return items.map((item, index) => {
      if (kind === 'fields') return parseFields(field.fields, item || {}, previousItems[index] || {});
      const type = field.types.find((candidate) => candidate.name === item?.type);
      if (!type) return undefined;
      const prev = previousItems[index]?.type === type.name ? previousItems[index] : {};
      return { type: type.name, ...parseFields(type.fields, item, prev) };
    }).filter(Boolean);
  }
  if (field.widget === 'boolean') return raw === '1';
  if (field.widget === 'number') {
    const number = Number.parseInt(clean(raw), 10);
    return Number.isNaN(number) ? undefined : number;
  }
  const text = clean(raw);
  return text === '' ? undefined : text;
}

/** Converts the submitted values for `fields` into JSON, keeping keys the schema does not know. */
export function parseFields(fields, raw, previous = {}) {
  const result = {};
  for (const field of fields || []) {
    const isList = field.widget === 'list' || (field.widget === 'relation' && field.multiple);
    const submitted = Boolean(raw) && Object.hasOwn(raw, field.name);
    if (!submitted) {
      if (previous[field.name] !== undefined) result[field.name] = previous[field.name];
      continue;
    }
    const value = parseField(field, raw[field.name], previous[field.name]);
    if (field.widget === 'boolean') {
      if (value || Object.hasOwn(previous, field.name)) result[field.name] = value;
    } else if (isList) {
      if (value.length || Object.hasOwn(previous, field.name)) result[field.name] = value;
    } else if (value !== undefined) result[field.name] = value;
  }
  for (const [key, value] of Object.entries(previous || {})) {
    if (!Object.hasOwn(result, key) && !(fields || []).some((field) => field.name === key)) result[key] = value;
  }
  return result;
}

