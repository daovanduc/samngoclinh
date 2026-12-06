// Reads cms/schema.yml (#48) and answers questions about collections, page files and fields.
import { readFile } from 'node:fs/promises';
import YAML from 'yaml';

/** Maps a schema collection name to the key used by scripts/validate-content.js. */
export const validationKey = { categories: 'categories', products: 'products', news: 'articles' };
/** Maps a page file entry to the key used by scripts/validate-content.js. */
export const pageValidationKey = { 'home-page': 'sections', 'products-page': 'listing', 'about-page': 'about' };

/** Public URL of an entry on the site, for "Xem trên web" links. */
export function entryUrl(collection, slug) {
  if (collection === 'products') return `/products/${slug}/`;
  if (collection === 'categories') return `/products/categories/${slug}/`;
  if (collection === 'news') return `/nhat-ky/${slug}/`;
  return '/';
}

export async function loadSchema(file) {
  const schema = YAML.parse(await readFile(file, 'utf8'));
  const collections = schema.collections.filter((collection) => collection.folder);
  const pages = schema.collections.filter((collection) => collection.files).flatMap((collection) => collection.files);
  return {
    raw: schema,
    mediaFolder: schema.media_folder,
    publicFolder: schema.public_folder,
    collections,
    pages,
    collection: (name) => collections.find((collection) => collection.name === name),
    page: (name) => pages.find((page) => page.name === name),
  };
}

/** A field is required unless the schema says `required: false` (Decap's convention). */
export const isRequired = (field) => field.required !== false;
