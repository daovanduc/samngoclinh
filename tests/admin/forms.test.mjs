import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseFields, renderFields, unflatten } from '../../server/forms.mjs';
import { loadSchema } from '../../server/schema.mjs';
import { formPairs, repoRoot } from './helpers.mjs';

const schema = await loadSchema(path.join(repoRoot, 'cms/schema.yml'));
const relations = {};
for (const collection of schema.collections) {
  const files = await readdir(path.join(repoRoot, collection.folder));
  relations[collection.name] = files.map((file) => ({ value: file.replace(/\.json$/, ''), label: file }));
}
// Saving trims surrounding whitespace; everything else must come back unchanged.
const trimmed = (value) => (typeof value === 'string' ? value.trim() : Array.isArray(value) ? value.map(trimmed)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, trimmed(item)])) : value);
const roundTrip = (fields, data) => {
  const html = `<form data-schema-form>${renderFields(fields, data, '', { relations })}</form>`;
  return parseFields(fields, unflatten(formPairs(html)), data);
};

describe('schema forms', () => {
  for (const collection of schema.collections) {
    it(`round-trips every ${collection.name} file unchanged`, async () => {
      for (const file of await readdir(path.join(repoRoot, collection.folder))) {
        const data = JSON.parse(await readFile(path.join(repoRoot, collection.folder, file), 'utf8'));
        assert.deepEqual(roundTrip(collection.fields, data), trimmed(data), `${collection.name}/${file}`);
      }
    });
  }
  for (const page of schema.pages) {
    it(`round-trips ${page.file} unchanged`, async () => {
      const data = JSON.parse(await readFile(path.join(repoRoot, page.file), 'utf8'));
      assert.deepEqual(roundTrip(page.fields, data), trimmed(data));
    });
  }

  it('reorders and removes list items by position and drops blank optional fields', () => {
    const fields = schema.collection('news').fields;
    const parsed = parseFields(fields, unflatten([
      ['title', '  Bài mới  '], ['date', '2026-12-06'], ['summary', 'Tóm tắt\r\nhai dòng'], ['image', ''],
      ['blocks.__list', '1'], ['blocks.1.type', 'text'], ['blocks.1.body', 'Thứ hai'], ['blocks.0.type', 'image'], ['blocks.0.image', '/a.jpg'], ['blocks.0.alt', 'A'],
      ['order', '3'], ['archived', '0'],
    ]));
    assert.deepEqual(parsed, { title: 'Bài mới', date: '2026-12-06', summary: 'Tóm tắt\nhai dòng', blocks: [{ type: 'image', image: '/a.jpg', alt: 'A' }, { type: 'text', body: 'Thứ hai' }], order: 3 });
  });

  it('keeps relation order, removes duplicates and keeps fields the schema does not know', () => {
    const fields = schema.page('home-page').fields;
    const parsed = parseFields(fields, unflatten([
      ['sections.__list', '1'], ['sections.0.type', 'featured'], ['sections.0.title', 'Nổi bật'],
      ['sections.0.products.__list', '1'], ['sections.0.products.0', 'b'], ['sections.0.products.1', 'a'], ['sections.0.products.2', 'b'], ['sections.0.products.3', ''],
    ]), { sections: [], legacy: true });
    assert.deepEqual(parsed, { sections: [{ type: 'featured', title: 'Nổi bật', products: ['b', 'a'] }], legacy: true });
  });

  it('fills schema defaults for new entries and escapes values', () => {
    const html = renderFields(schema.page('home-page').fields[0].types[0].fields, null, 'x', { relations });
    assert.match(html, /value="Xem sản phẩm"/);
    assert.ok(!renderFields([{ name: 'title', widget: 'string', label: 'T' }], { title: '"><script>' }, '', {}).includes('<script>'));
  });
});
