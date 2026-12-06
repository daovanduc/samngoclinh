// News articles ("Nhật ký Ngọc Linh" in the UI). Articles are made of ordered
// content blocks; legacy records with a single `body` render as one text block.
export type ArticleBlock =
  | { type: 'text'; body: string }
  | { type: 'image_text'; side?: 'left' | 'right'; image: string; alt: string; heading?: string; body: string }
  | { type: 'image'; image: string; alt: string; caption?: string };

type NewsRecord = {
  title: string;
  slug?: string;
  date: string;
  summary: string;
  blocks?: ArticleBlock[];
  body?: string;
  image?: string;
  banner?: string;
  banner_has_text?: boolean;
  order: number;
  archived?: boolean;
};

const files = import.meta.glob('./news/*.json', { eager: true, import: 'default' });

export const articles = Object.entries(files)
  .map(([path, value]) => {
    const record = value as NewsRecord;
    const filenameSlug = path.split('/').at(-1)!.replace(/\.json$/, '');
    const blocks: ArticleBlock[] = record.blocks?.length ? record.blocks : record.body ? [{ type: 'text', body: record.body }] : [];
    return { ...record, slug: record.slug || filenameSlug, blocks };
  })
  .filter((article) => !article.archived)
  .sort((a, b) => a.order - b.order || b.date.localeCompare(a.date));

export const articlePath = (slug: string) => `/nhat-ky/${slug}/`;
export const formatArticleDate = (date: string) =>
  new Intl.DateTimeFormat('vi-VN', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
