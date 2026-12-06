// Admin behaviour (#48): list add / remove / reorder, image upload, publish status.
// Inputs carry data-key (name relative to their parent); full names are recomputed
// from the DOM so reordering never needs server round trips.
(() => {
  const form = document.querySelector('[data-schema-form]');

  /** Full name of an input: keys of enclosing objects/lists plus item positions. */
  function fullName(input) {
    const parts = [];
    const key = input.dataset.key;
    if (input.hasAttribute('data-list-marker')) parts.unshift('__list');
    else if (key) parts.unshift(key);
    let node = input.parentElement;
    let fieldset = input.hasAttribute('data-list-marker') ? input.closest('[data-list]') : null;
    if (fieldset) { parts.unshift(fieldset.dataset.list); node = fieldset.parentElement; }
    while (node && node !== form) {
      if (node.classList.contains('item')) {
        const items = [...node.parentElement.children].filter((child) => child.classList.contains('item'));
        parts.unshift(String(items.indexOf(node)));
        const list = node.closest('[data-list]');
        parts.unshift(list.dataset.list);
        node = list.parentElement;
        continue;
      }
      if (node.dataset && node.dataset.object) parts.unshift(node.dataset.object);
      node = node.parentElement;
    }
    return parts.join('.');
  }

  function renumber() {
    form.querySelectorAll('[data-key]').forEach((input) => {
      if (input.closest('template')) return;
      const name = fullName(input);
      input.name = name;
      if (input.id && input.type !== 'hidden') {
        const label = form.querySelector(`label[for="${CSS.escape(input.id)}"]`);
        input.id = name;
        if (label) label.htmlFor = name;
      }
    });
  }

  let dirty = false;
  const markDirty = () => { dirty = true; };

  if (form) {
    form.addEventListener('input', markDirty);
    form.addEventListener('change', markDirty);
    form.addEventListener('submit', () => { renumber(); dirty = false; });
    window.addEventListener('beforeunload', (event) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });

    form.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button || !form.contains(button)) return;
      if (button.hasAttribute('data-add')) {
        const list = button.closest('[data-list]');
        const template = [...list.querySelectorAll(':scope > template')].find((candidate) => candidate.dataset.template === button.dataset.add);
        const fragment = template.content.cloneNode(true);
        const item = fragment.querySelector('.item');
        list.querySelector(':scope > .items').append(fragment);
        renumber(); markDirty();
        item.querySelector('input:not([type=hidden]), textarea, select')?.focus();
      } else if (button.hasAttribute('data-remove')) {
        const item = button.closest('.item');
        if (confirm('Xoá mục này?')) { item.remove(); renumber(); markDirty(); }
      } else if (button.dataset.move) {
        const item = button.closest('.item');
        const sibling = button.dataset.move === 'up' ? item.previousElementSibling : item.nextElementSibling;
        if (sibling && sibling.classList.contains('item')) {
          if (button.dataset.move === 'up') sibling.before(item); else sibling.after(item);
          renumber(); markDirty(); button.focus();
        }
      }
    });

    form.addEventListener('change', async (event) => {
      const fileInput = event.target.closest('input[data-upload]');
      if (!fileInput || !fileInput.files[0]) return;
      const field = fileInput.closest('.image-field');
      const text = field.querySelector('input[type=text]');
      const label = fileInput.closest('label');
      const file = fileInput.files[0];
      label.classList.add('busy');
      label.firstChild.textContent = 'Đang tải…';
      try {
        const response = await fetch('/admin/upload', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) } });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Tải ảnh thất bại.');
        text.value = result.path;
        const thumb = field.querySelector('.thumb');
        thumb.src = `/admin/media${result.path}`;
        thumb.hidden = false;
        markDirty();
      } catch (error) {
        alert(error.message);
      } finally {
        label.classList.remove('busy');
        label.firstChild.textContent = 'Tải ảnh lên';
        fileInput.value = '';
      }
    });

    form.addEventListener('input', (event) => {
      const text = event.target.closest('.image-field input[type=text]');
      if (!text) return;
      const thumb = text.closest('.image-field').querySelector('.thumb');
      thumb.hidden = !text.value;
      if (text.value.startsWith('/')) thumb.src = `/admin/media${text.value}`;
    });
  }

  document.querySelectorAll('form.archive-form').forEach((archive) => archive.addEventListener('submit', (event) => {
    if (!confirm(archive.querySelector('button').textContent.trim() + '?')) event.preventDefault();
  }));

  // Publish status in the header.
  const status = document.getElementById('publish-status');
  if (status) {
    const texts = { building: 'Đang xuất bản…', ok: 'Đã xuất bản', failed: 'Xuất bản lỗi', idle: '' };
    let timer;
    const poll = async () => {
      try {
        const response = await fetch('/admin/status', { headers: { Accept: 'application/json' } });
        if (!response.ok) return;
        const state = await response.json();
        status.textContent = texts[state.status] || '';
        status.className = `status status-${state.status}`;
        clearTimeout(timer);
        timer = setTimeout(poll, state.status === 'building' ? 2000 : 10000);
      } catch { timer = setTimeout(poll, 10000); }
    };
    poll();
  }
})();
