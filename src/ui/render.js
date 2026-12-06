import { classAverage, countStudents, formatNilai, overallAverage } from '../lib/academic.js';
import { SORT_OPTIONS, getSortLabel, normalizeKeyword, searchAndSort } from '../lib/query.js';
import { classPath } from '../lib/router.js';

/*
 * Seluruh data (nama, NRP, nilai, keyword) dimasukkan lewat textContent / createTextNode.
 * innerHTML tidak dipakai sama sekali.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  chevron: 'M5 7.5l5 5 5-5',
  close: 'M5 5l10 10M15 5L5 15',
  arrow: 'M4 10h12M11 5l5 5-5 5',
  info: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M10 8.5v5M10 5.5h.01',
};

function createDom(doc) {
  const h = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === false || value === null || value === undefined) continue;
      if (key === 'class') node.className = value;
      else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      const isNode = typeof child === 'object' && typeof child.nodeType === 'number';
      node.append(isNode ? child : doc.createTextNode(String(child)));
    }
    return node;
  };

  const icon = (name, className) => {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', className);
    const path = doc.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  };

  return { h, icon };
}

function formatKelasList(kelas) {
  if (kelas.length <= 1) return kelas.join('');
  if (kelas.length === 2) return `${kelas[0]} dan ${kelas[1]}`;
  return `${kelas.slice(0, -1).join(', ')}, dan ${kelas[kelas.length - 1]}`;
}

function stat(h, key, label, value) {
  return h('div', { class: 'stat' }, h('dt', {}, label), h('dd', { 'data-stat': key }, value));
}

/* ------------------------------------------------------------------ Navigasi */

export function renderNav(config, doc) {
  const { h, icon } = createDom(doc);
  const brand = h(
    'a',
    { href: '#/', id: 'nav-brand', class: 'nav-brand gap-2 no-underline' },
    h('img', {
      src: `${import.meta.env.BASE_URL}logoProvicomCuy.png`,
      alt: 'Logo Provicom',
      class: 'h-8 w-8 object-contain',
    }),
    config.namaSitus,
  );
  const toggle = h(
    'button',
    {
      type: 'button',
      id: 'kelas-toggle',
      class: 'nav-button',
      'aria-expanded': 'false',
      'aria-controls': 'kelas-menu',
    },
    'Kelas',
    icon('chevron', 'h-5 w-5'),
  );
  const links = new Map();
  const items = config.kelas.map((id) => {
    const link = h('a', { href: classPath(id), class: 'menu-link', 'data-kelas': id }, `Kelas ${id}`);
    links.set(id, link);
    return h('li', {}, link);
  });
  const menu = h('ul', { id: 'kelas-menu', class: 'menu-panel', hidden: true }, items);
  const wrapper = h('div', { id: 'kelas-dropdown', class: 'sm:relative' }, toggle, menu);
  const nav = h(
    'nav',
    { 'aria-label': 'Navigasi utama', class: 'flex w-full items-center justify-between gap-3' },
    brand,
    wrapper,
  );
  return { nav, brand, toggle, menu, wrapper, links };
}

export function isMenuOpen(refs) {
  return refs.toggle.getAttribute('aria-expanded') === 'true';
}

export function setMenuOpen(refs, open) {
  refs.menu.hidden = !open;
  refs.toggle.setAttribute('aria-expanded', String(open));
}

export function updateNav(refs, route) {
  const onDashboard = route.view === 'dashboard';
  if (onDashboard) refs.brand.setAttribute('aria-current', 'page');
  else refs.brand.removeAttribute('aria-current');
  refs.brand.dataset.active = String(onDashboard);

  const onClass = route.view === 'kelas';
  refs.toggle.dataset.active = String(onClass);
  for (const [id, link] of refs.links) {
    const active = onClass && route.activeClass === id;
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    link.dataset.active = String(active);
  }
}

/* ------------------------------------------------------------------ Dashboard */

export function renderDashboard(byClass, config, doc) {
  const { h, icon } = createDom(doc);
  const ids = config.kelas.filter((id) => Array.isArray(byClass[id]));
  const total = countStudents(byClass, ids);
  const average = formatNilai(overallAverage(byClass, ids), config.locale);

  const hero = h(
    'section',
    { class: 'space-y-4' },
    h(
      'p',
      { class: 'badge', role: 'note' },
      icon('info', 'h-4 w-4 shrink-0'),
      'Data dummy untuk demonstrasi. Bukan data mahasiswa sebenarnya.',
    ),
    h('h1', { class: 'page-title', tabindex: '-1' }, config.namaPraktikum),
    h('p', { class: 'text-lg text-ink' }, `${config.laboratorium} · ${config.periode}`),
    h('p', { class: 'max-w-prose text-ink-muted' }, config.deskripsi),
  );

  const stats = h(
    'section',
    { 'aria-labelledby': 'judul-ringkasan' },
    h('h2', { id: 'judul-ringkasan', class: 'section-title' }, 'Ringkasan Data'),
    h(
      'dl',
      { class: 'mt-4 grid gap-4 sm:grid-cols-3' },
      stat(h, 'total-kelas', 'Total Kelas', String(ids.length)),
      stat(h, 'total-praktikan', 'Total Praktikan', String(total)),
      stat(h, 'rata-rata', 'Rata-rata Nilai', average),
    ),
  );

  const cards = ids.map((id) => {
    const count = byClass[id].length;
    const avg = formatNilai(classAverage(byClass[id]), config.locale);
    return h(
      'li',
      {},
      h(
        'a',
        {
          href: classPath(id),
          class: 'card class-card',
          'aria-label': `Kelas ${id}, ${count} praktikan, rata-rata nilai ${avg}`,
        },
        h('span', { class: 'text-xl font-semibold text-ink' }, `Kelas ${id}`),
        h('span', { class: 'text-ink-muted' }, `${count} praktikan`),
        h('span', { class: 'text-ink-muted' }, 'Rata-rata: ', h('strong', { class: 'font-semibold tabular-nums text-ink' }, avg)),
        h('span', { class: 'mt-2 inline-flex items-center gap-1 font-medium text-accent' }, 'Buka kelas', icon('arrow', 'h-4 w-4')),
      ),
    );
  });

  const classes = h(
    'section',
    { 'aria-labelledby': 'judul-kelas' },
    h('h2', { id: 'judul-kelas', class: 'section-title' }, 'Pilih Kelas'),
    h('ul', { class: 'mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4' }, cards),
  );

  return h('div', { class: 'container-page space-y-10' }, hero, stats, classes);
}

/* ------------------------------------------------------------------ Halaman kelas */

function th(h, label, className) {
  return h('th', { scope: 'col', class: className }, label);
}

export function renderClassPage({ classId, students, config, sort, query }, doc) {
  const { h, icon } = createDom(doc);
  const input = h('input', {
    id: 'cari-praktikan',
    type: 'search',
    class: 'field-control pr-12',
    placeholder: 'Nama atau NRP',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: '100',
    value: query || false,
  });
  const clearButton = h(
    'button',
    {
      type: 'button',
      class: 'icon-btn',
      'data-action': 'hapus-pencarian',
      'aria-label': 'Hapus pencarian',
      hidden: true,
    },
    icon('close', 'h-5 w-5'),
  );
  const select = h(
    'select',
    { id: 'urutkan', class: 'field-control mt-1' },
    SORT_OPTIONS.map((option) => h('option', { value: option.value, selected: option.value === sort }, option.label)),
  );

  const controls = h(
    'div',
    { class: 'grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]' },
    h(
      'div',
      {},
      h('label', { for: 'cari-praktikan', class: 'field-label' }, 'Cari praktikan'),
      h('div', { class: 'relative mt-1' }, input, clearButton),
    ),
    h('div', {}, h('label', { for: 'urutkan', class: 'field-label' }, 'Urutkan'), select),
  );

  const table = h(
    'table',
    { class: 'data-table' },
    h('caption', { id: 'caption-tabel', class: 'sr-only' }),
    h(
      'thead',
      {},
      h('tr', {}, th(h, 'No.', 'col-no'), th(h, 'NRP', 'col-nrp'), th(h, 'Nama Lengkap', 'col-nama'), th(h, 'Nilai Praktikum', 'col-nilai')),
    ),
    h('tbody', { id: 'tbody-praktikan' }),
  );
  const tableWrap = h(
    'div',
    {
      id: 'tabel-wrap',
      class: 'table-wrap',
      role: 'region',
      tabindex: '0',
      'aria-label': `Tabel nilai Kelas ${classId}, dapat digulir ke samping`,
    },
    table,
  );
  const empty = h(
    'div',
    { id: 'kosong', class: 'empty-state', hidden: true },
    h('h2', { class: 'text-lg font-semibold text-ink' }, 'Tidak ada praktikan yang cocok'),
    h('p', { class: 'mt-1 text-ink-muted' }, 'Periksa ejaan nama atau NRP, atau gunakan kata yang lebih pendek.'),
    h('button', { type: 'button', class: 'btn mt-4', 'data-action': 'hapus-pencarian' }, 'Hapus pencarian'),
  );

  const view = h(
    'div',
    { class: 'container-page space-y-6', 'data-kelas': classId },
    h(
      'header',
      {},
      h('h1', { id: 'judul-halaman', class: 'page-title', tabindex: '-1' }, `Kelas ${classId}`),
      h('p', { class: 'mt-1 text-ink-muted' }, `${config.namaPraktikum} · ${config.periode}`),
    ),
    h(
      'dl',
      { class: 'grid gap-4 sm:grid-cols-2' },
      stat(h, 'total-praktikan', 'Total Praktikan', String(students.length)),
      stat(h, 'rata-rata', 'Rata-rata Nilai', formatNilai(classAverage(students), config.locale)),
    ),
    controls,
    h('p', { id: 'ringkasan-hasil', class: 'text-ink-muted' }),
    tableWrap,
    empty,
  );

  updateClassResults(view, { classId, students, query, sort, locale: config.locale });
  return view;
}

/**
 * Memperbarui hanya ringkasan, caption, tbody, dan empty state.
 * Input pencarian dan select sorting tidak dibuat ulang agar focus dan kursor tidak hilang.
 * Mengembalikan jumlah hasil yang ditampilkan.
 */
export function updateClassResults(view, { classId, students, query, sort, locale }) {
  const { h } = createDom(view.ownerDocument);
  const results = searchAndSort(students, query, sort, locale);
  const searching = normalizeKeyword(query) !== '';

  const rows = results.map((student, index) =>
    h(
      'tr',
      {},
      h('td', { class: 'num' }, String(index + 1)),
      h('td', { class: 'num' }, student.nrp),
      h('th', { scope: 'row', class: 'name-cell' }, student.nama),
      h('td', { class: 'score' }, formatNilai(student.nilai, locale)),
    ),
  );
  view.querySelector('#tbody-praktikan').replaceChildren(...rows);
  view.querySelector('#caption-tabel').textContent = `Nilai Praktikum Kelas ${classId}, diurutkan berdasarkan ${getSortLabel(sort)}`;
  view.querySelector('#ringkasan-hasil').textContent = searching
    ? `Menampilkan ${results.length} dari ${students.length} praktikan`
    : `Menampilkan semua ${students.length} praktikan`;
  view.querySelector('[data-action="hapus-pencarian"]').hidden = String(query ?? '') === '';
  view.querySelector('#kosong').hidden = results.length > 0;
  view.querySelector('#tabel-wrap').hidden = results.length === 0;
  return results.length;
}

/* ------------------------------------------------------------------ State lain */

export function renderNotFound(reason, config, doc) {
  const { h } = createDom(doc);
  const isKelas = reason === 'kelas';
  return h(
    'section',
    { class: 'container-page' },
    h('h1', { class: 'page-title', tabindex: '-1' }, isKelas ? 'Kelas tidak ditemukan' : 'Halaman tidak ditemukan'),
    h(
      'p',
      { class: 'mt-3 max-w-prose text-ink-muted' },
      isKelas
        ? `Kelas yang tersedia adalah ${formatKelasList(config.kelas)}.`
        : 'Alamat ini tidak sesuai dengan halaman mana pun. Kembali ke Dashboard atau pilih kelas dari menu Kelas.',
    ),
    h('a', { href: '#/', class: 'btn mt-6' }, 'Kembali ke Dashboard'),
  );
}

export function renderDataError(doc) {
  const { h } = createDom(doc);
  return h(
    'section',
    { class: 'container-page', role: 'alert' },
    h('h1', { class: 'page-title', tabindex: '-1' }, 'Data nilai belum dapat ditampilkan'),
    h(
      'p',
      { class: 'mt-3 max-w-prose text-ink-muted' },
      'Terjadi masalah pada data praktikum, sehingga halaman tidak dimuat. Muat ulang halaman. Jika masalah berlanjut, hubungi pengelola laboratorium.',
    ),
    h('button', { type: 'button', class: 'btn mt-6', 'data-action': 'muat-ulang' }, 'Muat ulang halaman'),
  );
}

export function renderFatalError(doc) {
  const { h } = createDom(doc);
  return h(
    'section',
    { class: 'container-page', role: 'alert' },
    h('h1', { class: 'page-title', tabindex: '-1' }, 'Situs tidak dapat dimuat'),
    h(
      'p',
      { class: 'mt-3 max-w-prose text-ink-muted' },
      'Sebagian berkas gagal dimuat. Muat ulang halaman, dan periksa koneksi internet jika masih gagal.',
    ),
    h('button', { type: 'button', class: 'btn mt-6', 'data-action': 'muat-ulang' }, 'Muat ulang halaman'),
  );
}
