// Reading, validating and atomically writing the site's JSON content (#48).
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadRepository, validateContent } from '../scripts/validate-content.js';
import { pageValidationKey, validationKey } from './schema.mjs';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Vietnamese, URL-safe slug: "Sâm Ngọc Linh 500ml" → "sam-ngoc-linh-500ml". */
export function slugify(text) {
  return String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 80).replace(/-+$/, '');
}

export async function writeJsonAtomic(file, data) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`);
  await rename(tmp, file);
}

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

/** Translates validator messages into Vietnamese, using schema labels where possible. */
export function translateError(message, labels = {}) {
  const label = (name) => labels[name] || name;
  return message
    .replace(/^homepage section (\d+)/, 'Trang chủ, phần $1')
    .replace(/^products page section (\d+)/, 'Trang Sản phẩm, phần $1')
    .replace(/^about page section (\d+)/, 'Trang Giới thiệu, phần $1')
    .replace(/^homepage sections: at least one section is required/, 'Trang chủ cần ít nhất một phần.')
    .replace(/^(categories|products|articles)\/([^:,]+)/, (_, kind, slug) => `${{ categories: 'Danh mục', products: 'Sản phẩm', articles: 'Bài viết' }[kind]} “${slug}”`)
    .replace(/, block (\d+)/, ', khối $1').replace(/, slide (\d+)/, ', slide $1').replace(/, certificate (\d+)/, ', chứng nhận $1').replace(/, item (\d+)/, ', thẻ $1')
    .replace(/required field "([^"]+)" is missing/, (_, name) => `chưa nhập “${label(name)}”`)
    .replace(/invalid slug "([^"]*)" \(use lowercase letters, numbers, and hyphens\)/, 'đường dẫn “$1” không hợp lệ (chỉ dùng chữ thường không dấu, số và gạch ngang)')
    .replace(/"order" must be a non-negative integer/, '“Thứ tự hiển thị” phải là số nguyên ≥ 0')
    .replace(/duplicate slug "([^"]+)"/, 'đường dẫn “$1” đã được dùng')
    .replace(/"date" must use YYYY-MM-DD/, 'ngày không hợp lệ')
    .replace(/add at least one content block/, 'cần ít nhất một khối nội dung')
    .replace(/add at least one hero slide/, 'cần ít nhất một slide')
    .replace(/unknown category "([^"]+)"/, 'danh mục “$1” không tồn tại hoặc đã ẩn')
    .replace(/unknown related product "([^"]+)"/, 'sản phẩm liên quan “$1” không tồn tại hoặc đã ẩn')
    .replace(/unknown product "([^"]+)"/, 'sản phẩm “$1” không tồn tại hoặc đã ẩn')
    .replace(/a product cannot be related to itself/, 'sản phẩm không thể liên quan tới chính nó')
    .replace(/button link must start with \/ or https:\/\//, 'link của nút phải bắt đầu bằng / hoặc https://')
    .replace(/"side" must be left or right/, 'vị trí ảnh phải là trái hoặc phải')
    .replace(/unsupported (section|block) type "([^"]*)"/, 'loại “$2” không được hỗ trợ');
}

function collectLabels(fields, labels = {}) {
  for (const field of fields || []) {
    if (!labels[field.name]) labels[field.name] = field.label;
    collectLabels(field.fields, labels);
    for (const type of field.types || []) collectLabels(type.fields, labels);
  }
  return labels;
}

export function createContent({ root, schema }) {
  const dirOf = (collection) => path.join(root, collection.folder);
  const fileOf = (collection, slug) => path.join(dirOf(collection), `${slug}.json`);
  const labels = {};
  for (const collection of schema.collections) collectLabels(collection.fields, labels);
  for (const page of schema.pages) collectLabels(page.fields, labels);

  async function listEntries(collection) {
    const files = (await readdir(dirOf(collection)).catch(() => [])).filter((name) => name.endsWith('.json'));
    const entries = await Promise.all(files.map(async (name) => ({ slug: name.replace(/\.json$/, ''), data: await readJson(path.join(dirOf(collection), name)) })));
    return entries.sort((a, b) => Number(Boolean(a.data.archived)) - Number(Boolean(b.data.archived))
      || (a.data.order ?? 0) - (b.data.order ?? 0)
      || String(a.data.title).localeCompare(String(b.data.title), 'vi'));
  }

  async function readEntry(collection, slug) {
    if (!SLUG.test(slug)) return null;
    try { return await readJson(fileOf(collection, slug)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }

  const readPage = (page) => readJson(path.join(root, page.file));

  /** Validates the whole content set with one change applied; returns Vietnamese messages. */
  async function validateWith(apply) {
    const repository = await loadRepository(root);
    apply(repository);
    return validateContent(repository).map((message) => translateError(message, labels));
  }

  /**
   * Saves a collection entry. `slug` is null for a new entry; the slug then comes from
   * `requestedSlug` or the title. Existing entries keep their slug (URLs never change).
   */
  async function saveEntry(collection, slug, data, { requestedSlug } = {}) {
    const isNew = !slug;
    let finalSlug = slug;
    if (isNew) {
      finalSlug = (collection.name === 'news' ? data.slug : requestedSlug) || slugify(data.title);
      if (!SLUG.test(finalSlug || '')) return { errors: ['Đường dẫn (slug) không hợp lệ: chỉ dùng chữ thường không dấu, số và gạch ngang.'] };
      if (await readEntry(collection, finalSlug)) return { errors: [`Đường dẫn “${finalSlug}” đã được dùng. Hãy đặt tên khác hoặc nhập đường dẫn khác.`] };
    }
    const record = { ...data };
    if (collection.name === 'news') record.slug = finalSlug;
    else delete record.slug;
    const key = validationKey[collection.name];
    const errors = await validateWith((repository) => {
      const list = repository[key].filter((entry) => (collection.name === 'news' ? entry.slug !== (slug ?? finalSlug) : entry.slug !== finalSlug));
      list.push(collection.name === 'news' ? record : { ...record, slug: finalSlug });
      repository[key] = list;
    });
    if (errors.length) return { errors, slug: finalSlug };
    await writeJsonAtomic(fileOf(collection, finalSlug), record);
    return { errors: [], slug: finalSlug, created: isNew };
  }

  async function savePage(page, data) {
    const key = pageValidationKey[page.name];
    const errors = await validateWith((repository) => { repository[key] = data.sections ?? []; });
    if (errors.length) return { errors };
    const current = await readPage(page).catch(() => ({}));
    await writeJsonAtomic(path.join(root, page.file), { ...current, ...data });
    return { errors: [] };
  }

  async function setArchived(collection, slug, archived) {
    const data = await readEntry(collection, slug);
    if (!data) return { errors: ['Không tìm thấy mục này.'] };
    return saveEntry(collection, slug, { ...data, archived });
  }

  return { listEntries, readEntry, readPage, saveEntry, savePage, setArchived, labels };
}
