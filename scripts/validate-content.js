import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const supportedSections = new Set(['hero', 'categories', 'featured', 'recipes', 'values', 'certificates', 'contact']);
const required = {
  categories: ['title', 'image', 'alt', 'order'],
  products: ['title', 'category', 'image', 'alt', 'summary', 'date', 'order'],
  articles: ['title', 'date', 'summary', 'order'],
};
const nonblank = (value) => typeof value === 'string' && value.trim().length > 0;
const validSlug = (value) => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export function validateContent({ categories, products, articles, sections, listing = [], about = [] }) {
  const errors = [];
  for (const [kind, records] of Object.entries({ categories, products, articles })) {
    const seen = new Set();
    for (const record of records) {
      const label = `${kind}/${record.slug ?? '(missing slug)'}`;
      for (const field of ['slug', ...required[kind]]) {
        if (field === 'slug' && kind === 'articles' && !record.slug) errors.push(`${label}: required field "slug" is missing`);
        else if (field === 'slug' && !validSlug(record.slug)) errors.push(`${label}: invalid slug "${record.slug}" (use lowercase letters, numbers, and hyphens)`);
        else if (field === 'order' && (!Number.isInteger(record.order) || record.order < 0)) errors.push(`${label}: "order" must be a non-negative integer`);
        else if (field !== 'slug' && field !== 'order' && !nonblank(record[field])) errors.push(`${label}: required field "${field}" is missing`);
      }
      if (validSlug(record.slug)) {
        if (seen.has(record.slug)) errors.push(`${label}: duplicate slug "${record.slug}"`);
        seen.add(record.slug);
      }
      if (['articles', 'products'].includes(kind) && nonblank(record.date) && !/^\d{4}-\d{2}-\d{2}$/.test(record.date)) errors.push(`${label}: "date" must use YYYY-MM-DD`);
    }
  }
  for (const article of articles) {
    const label = `articles/${article.slug ?? '(missing slug)'}`;
    const blocks = article.blocks ?? (nonblank(article.body) ? [{ type: 'text', body: article.body }] : []);
    if (!Array.isArray(blocks) || blocks.length === 0) errors.push(`${label}: add at least one content block`);
    blocks.forEach((block, index) => {
      const where = `${label}, block ${index + 1}`;
      if (!['text', 'image_text', 'image'].includes(block?.type)) { errors.push(`${where}: unsupported block type "${block?.type ?? ''}"`); return; }
      if (['text', 'image_text'].includes(block.type) && !nonblank(block.body)) errors.push(`${where}: required field "body" is missing`);
      if (['image_text', 'image'].includes(block.type)) {
        if (!nonblank(block.image)) errors.push(`${where}: required field "image" is missing`);
        if (!nonblank(block.alt)) errors.push(`${where}: required field "alt" is missing`);
      }
      if (block.type === 'image_text' && block.side && !['left', 'right'].includes(block.side)) errors.push(`${where}: "side" must be left or right`);
    });
  }
  const categorySlugs = new Set(categories.filter((record) => !record.archived).map((record) => record.slug));
  const productSlugs = new Set(products.filter((record) => !record.archived).map((record) => record.slug));
  for (const product of products.filter((record) => !record.archived)) {
    if (nonblank(product.category) && !categorySlugs.has(product.category)) errors.push(`products/${product.slug}: unknown category "${product.category}"`);
    (product.related ?? []).forEach((slug) => {
      if (slug === product.slug) errors.push(`products/${product.slug}: a product cannot be related to itself`);
      else if (!productSlugs.has(slug)) errors.push(`products/${product.slug}: unknown related product "${slug}"`);
    });
  }
  sections.forEach((section, index) => {
    const label = `homepage section ${index + 1}`;
    if (!section || !supportedSections.has(section.type)) errors.push(`${label}: unsupported section type "${section?.type ?? ''}"`);
    if (!nonblank(section?.title)) errors.push(`${label}: required field "title" is missing`);
    if (['hero', 'contact'].includes(section?.type) && !nonblank(section.body)) errors.push(`${label}: required field "body" is missing`);
    if (section?.type === 'hero' && nonblank(section.cta_link) && !/^(\/|https:\/\/)/.test(section.cta_link)) errors.push(`${label}: button link must start with / or https://`);
    if (section?.type === 'hero') {
      if (!Array.isArray(section.slides) || section.slides.length === 0) errors.push(`${label}: add at least one hero slide`);
      (section.slides ?? []).forEach((slide, slideIndex) => {
        if (!nonblank(slide?.image)) errors.push(`${label}, slide ${slideIndex + 1}: required field "image" is missing`);
        if (!nonblank(slide?.alt)) errors.push(`${label}, slide ${slideIndex + 1}: required field "alt" is missing`);
      });
    }
    if (section?.type === 'categories') {
      (section.categories ?? []).forEach((slug) => { if (!categorySlugs.has(slug)) errors.push(`${label}: unknown category "${slug}"`); });
    }
    if (section?.type === 'featured') {
      (section.products ?? []).forEach((slug) => { if (!productSlugs.has(slug)) errors.push(`${label}: unknown product "${slug}"`); });
    }
    if (section?.type === 'certificates') {
      (section.items ?? []).forEach((item, itemIndex) => {
        if (!nonblank(item?.image)) errors.push(`${label}, certificate ${itemIndex + 1}: required field "image" is missing`);
        if (!nonblank(item?.alt)) errors.push(`${label}, certificate ${itemIndex + 1}: required field "alt" is missing`);
      });
    }
    if (['recipes', 'values'].includes(section?.type)) {
      (section.items ?? []).forEach((item, itemIndex) => {
        if (!nonblank(item?.title)) errors.push(`${label}, item ${itemIndex + 1}: required field "title" is missing`);
      });
    }
  });
  if (sections.length === 0) errors.push('homepage sections: at least one section is required');
  about.forEach((section, index) => {
    const label = `about page section ${index + 1}`;
    if (!section || !['hero', 'image_text', 'text'].includes(section.type)) errors.push(`${label}: unsupported section type "${section?.type ?? ''}"`);
    if (!nonblank(section?.title)) errors.push(`${label}: required field "title" is missing`);
    if (['image_text', 'text'].includes(section?.type) && !nonblank(section.body)) errors.push(`${label}: required field "body" is missing`);
    if (['hero', 'image_text'].includes(section?.type) && nonblank(section.image) && !nonblank(section.alt)) errors.push(`${label}: required field "alt" is missing`);
    if (section?.type === 'image_text' && !nonblank(section.image)) errors.push(`${label}: required field "image" is missing`);
  });
  listing.forEach((section, index) => {
    const label = `products page section ${index + 1}`;
    if (!section || !['catalog', 'bestsellers'].includes(section.type)) errors.push(`${label}: unsupported section type "${section?.type ?? ''}"`);
    if (!nonblank(section?.title)) errors.push(`${label}: required field "title" is missing`);
    if (section?.type === 'bestsellers') (section.products ?? []).forEach((slug) => { if (!productSlugs.has(slug)) errors.push(`${label}: unknown product "${slug}"`); });
  });
  return errors;
}

async function recordsIn(directory, kind) {
  const files = (await readdir(directory)).filter((name) => name.endsWith('.json'));
  return Promise.all(files.map(async (filename) => {
    const record = JSON.parse(await readFile(path.join(directory, filename), 'utf8'));
    return { ...record, slug: kind === 'articles' ? record.slug : filename.replace(/\.json$/, '') };
  }));
}

/** Reads every content file the site builds from (also used by the self-hosted admin). */
export async function loadRepository(root = process.cwd()) {
  const [categories, products, articles, page, listingPage, aboutPage] = await Promise.all([
    recordsIn(path.join(root, 'src/data/categories'), 'categories'),
    recordsIn(path.join(root, 'src/data/products'), 'products'),
    recordsIn(path.join(root, 'src/data/news'), 'articles'),
    readFile(path.join(root, 'src/data/pages/home.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'src/data/pages/products.json'), 'utf8').then(JSON.parse),
    readFile(path.join(root, 'src/data/pages/about.json'), 'utf8').then(JSON.parse),
  ]);
  return { categories, products, articles, sections: page.sections ?? [], listing: listingPage.sections ?? [], about: aboutPage.sections ?? [] };
}

export async function validateRepository(root = process.cwd()) {
  return validateContent(await loadRepository(root));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  try {
    const errors = await validateRepository();
    if (errors.length) {
      console.error(`Content validation failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):\n- ${errors.join('\n- ')}`);
      process.exitCode = 1;
    } else console.log('Content validation passed.');
  } catch (error) {
    console.error(`Content validation could not read repository content: ${error.message}`);
    process.exitCode = 1;
  }
}


