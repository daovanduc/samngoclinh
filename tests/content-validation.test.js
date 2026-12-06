import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateContent } from '../scripts/validate-content.js';

const valid = {
  categories: [{ slug: 'herbs', title: 'Herbs', image: '/herbs.jpg', alt: 'Herbs', order: 1 }],
  products: [{ slug: 'tea-500ml', title: 'Tea', category: 'herbs', image: '/tea.jpg', alt: 'Tea', summary: '500 ml', date: '2026-10-01', order: 1 }],
  articles: [{ slug: 'story', title: 'Story', date: '2026-10-01', summary: 'Summary', blocks: [{ type: 'text', body: 'Body' }], order: 1 }],
  sections: [{ type: 'hero', title: 'Welcome', body: 'Hello', slides: [{ image: '/hero.jpg', alt: 'Forest' }] }],
};

describe('content validation', () => {
  it('accepts complete content with valid references', () => assert.deepEqual(validateContent(valid), []));
  it('rejects missing required fields and invalid category references', () => {
    const errors = validateContent({ ...valid, products: [{ ...valid.products[0], title: '', category: 'missing' }] });
    assert.match(errors.join('\n'), /products\/tea-500ml.*title/);
    assert.match(errors.join('\n'), /unknown category "missing"/);
  });
  it('rejects duplicate and malformed slugs', () => {
    const errors = validateContent({ ...valid, categories: [...valid.categories, { ...valid.categories[0], title: 'Other' }], articles: [{ ...valid.articles[0], slug: 'Bad Slug' }] });
    assert.match(errors.join('\n'), /duplicate slug "herbs"/);
    assert.match(errors.join('\n'), /invalid slug "Bad Slug"/);
  });
  it('rejects unknown or incomplete authored sections', () => {
    const errors = validateContent({ ...valid, sections: [{ type: 'unknown', title: '' }] });
    assert.match(errors.join('\n'), /unsupported section type/);
    assert.match(errors.join('\n'), /section 1.*title/);
  });
  it('requires hero slides with images and alt text', () => {
    const errors = validateContent({ ...valid, sections: [{ type: 'hero', title: 'Welcome', body: 'Hello', slides: [{ image: '/hero.jpg', alt: '' }] }] });
    assert.match(errors.join('\n'), /slide 1.*alt/);
    assert.match(validateContent({ ...valid, sections: [{ type: 'hero', title: 'Welcome', body: 'Hello' }] }).join('\n'), /at least one hero slide/);
  });
  it('checks homepage category, featured product, and certificate references', () => {
    const sections = [
      { type: 'categories', title: 'Xem nhanh', categories: ['herbs', 'missing-cat'] },
      { type: 'featured', title: 'Nổi bật', products: ['tea-500ml', 'missing-product'] },
      { type: 'certificates', title: 'Chứng nhận', items: [{ image: '/c.jpg', alt: '' }] },
    ];
    const errors = validateContent({ ...valid, sections }).join('\n');
    assert.match(errors, /unknown category "missing-cat"/);
    assert.match(errors, /unknown product "missing-product"/);
    assert.match(errors, /certificate 1.*alt/);
    assert.doesNotMatch(errors, /"herbs"|"tea-500ml"/);
  });
  it('requires product dates and checks best-seller references', () => {
    const errors = validateContent({ ...valid, products: [{ ...valid.products[0], date: '01/10/2026' }], listing: [{ type: 'bestsellers', title: 'Bán chạy', products: ['nope'] }] }).join('\n');
    assert.match(errors, /tea-500ml.*YYYY-MM-DD/);
    assert.match(errors, /products page section 1: unknown product "nope"/);
  });
  it('checks related product overrides', () => {
    const errors = validateContent({ ...valid, products: [{ ...valid.products[0], related: ['tea-500ml', 'ghost'] }] }).join('\n');
    assert.match(errors, /cannot be related to itself/);
    assert.match(errors, /unknown related product "ghost"/);
  });
  it('validates article content blocks', () => {
    const blocks = [{ type: 'image_text', side: 'top', image: '/a.jpg', alt: '', body: 'x' }, { type: 'video' }, { type: 'image', image: '' , alt: 'x' }];
    const errors = validateContent({ ...valid, articles: [{ ...valid.articles[0], blocks }] }).join('\n');
    assert.match(errors, /block 1.*alt/);
    assert.match(errors, /block 1.*left or right/);
    assert.match(errors, /block 2: unsupported block type "video"/);
    assert.match(errors, /block 3.*image/);
    assert.match(validateContent({ ...valid, articles: [{ ...valid.articles[0], blocks: [] }] }).join('\n'), /at least one content block/);
  });
  it('validates about page sections', () => {
    const errors = validateContent({ ...valid, about: [{ type: 'image_text', title: 'Câu chuyện', body: '' }, { type: 'hero', title: 'Về chúng tôi', image: '/h.jpg' }] }).join('\n');
    assert.match(errors, /about page section 1.*body/);
    assert.match(errors, /about page section 1.*image/);
    assert.match(errors, /about page section 2.*alt/);
  });
  it('accepts recipe and value cards and rejects untitled cards', () => {
    const items = [{ icon: '⭐', title: 'Chất lượng', body: 'Chọn lọc kỹ càng' }];
    assert.deepEqual(validateContent({ ...valid, sections: [{ type: 'recipes', title: 'Công thức', items }, { type: 'values', title: 'Giá trị', items }] }), []);
    const errors = validateContent({ ...valid, sections: [{ type: 'values', title: 'Giá trị', items: [{ title: '' }] }] });
    assert.match(errors.join('\n'), /section 1, item 1.*title/);
  });
});
