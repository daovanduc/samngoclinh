# Sâm Ngọc Linh Product Catalog

Vocabulary for the public product catalog and editorial content managed by the site.

## Catalog

**Product**:
A distinct catalog item shown on the product listing and its own detail page. Different package sizes are represented as separate products.
_Avoid_: Product variant, when referring to a separately listed size

**Product category**:
A named grouping for the catalog. Each product has one primary product category, and a category page lists the products assigned to it.
_Avoid_: Product type

## Editorial content

**News article**:
A news item shown in the news list and opened on its own article page. Its body is an ordered list of content blocks (text, image + text, full-width image).
The public UI labels news articles "Nhật ký Ngọc Linh" and serves them under `/nhat-ky/`; code and the CMS collection keep the name `news`.
_Avoid_: Blog post

**Page section**:
A predesigned content block that an editor can add, remove, or reorder on a public page. Each page type allows only the section types designed for it.
_Avoid_: Frame

## Publishing

**Admin**:
The site's own editing interface at `/admin`, served from the owner's VPS. It is the only way editors change content in production.
_Avoid_: CMS (when meaning a third-party product), Decap

**Release**:
One complete build of the static site in its own timestamped folder on the VPS. Exactly one release is live; `current` points to it.

**Publish**:
Building a new release from the saved content and switching the live site to it. Happens automatically after each save; a failed build never replaces the live release.
