import './style.css';
import { APP_CONFIG, validateAppConfig } from './config.js';
import { studentsByClass, validateStudentsByClass } from './data/praktikum.js';
import { DEFAULT_SORT, isValidSort, normalizeKeyword } from './lib/query.js';
import { getDocumentTitle, parseRoute, routeKey } from './lib/router.js';
import {
  isMenuOpen,
  renderClassPage,
  renderDashboard,
  renderDataError,
  renderFatalError,
  renderNav,
  renderNotFound,
  setMenuOpen,
  updateClassResults,
  updateNav,
} from './ui/render.js';

const LIVE_DELAY_MS = 500;

/**
 * Inisialisasi aplikasi. Seluruh listener dipasang sekali di sini (delegasi untuk konten dinamis);
 * render ulang tidak pernah menambah listener.
 */
export function initApp({ data = studentsByClass, config = APP_CONFIG, doc = document } = {}) {
  const win = doc.defaultView;
  const view = doc.getElementById('app-view');
  const navRoot = doc.getElementById('nav-root');
  const live = doc.getElementById('live-region');

  // State terpusat. Route aktif disimpan sebagai view + activeClass.
  const state = { view: 'dashboard', activeClass: null, query: '', sort: DEFAULT_SORT };

  const cleanups = [];
  let navRefs = null;
  let currentKey = null;
  let liveTimer = null;
  let destroyed = false;

  const on = (target, type, handler) => {
    if (destroyed || !target) return;
    target.addEventListener(type, handler);
    cleanups.push(() => target.removeEventListener(type, handler));
  };
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    if (liveTimer !== null) {
      clearTimeout(liveTimer);
      liveTimer = null;
    }
    cleanups.splice(0).forEach((fn) => fn());
    if (live) live.textContent = '';
  };
  const api = { state, destroy, listenerCount: () => cleanups.length };

  const markReady = () => {
    globalThis.__nilaiPraktikumReady = true;
  };
  const setLive = (text) => {
    if (!destroyed && live && live.textContent !== text) live.textContent = text;
  };
  const showFatal = () => {
    view.replaceChildren(renderFatalError(doc));
    doc.title = `Terjadi masalah — ${config.namaSitus}`;
    markReady();
  };

  if (!view) return api;

  const classStudents = () => data[state.activeClass];

  const refresh = () => {
    if (state.view !== 'kelas') return 0;
    return updateClassResults(view, {
      classId: state.activeClass,
      students: classStudents(),
      query: state.query,
      sort: state.sort,
      locale: config.locale,
    });
  };

  const scheduleSearchAnnounce = (count) => {
    if (destroyed) return;
    clearTimeout(liveTimer);
    const total = classStudents().length;
    const text =
      normalizeKeyword(state.query) === ''
        ? `Menampilkan semua ${total} praktikan.`
        : `${count} dari ${total} praktikan cocok.`;
    liveTimer = setTimeout(() => {
      liveTimer = null;
      setLive(text);
    }, LIVE_DELAY_MS);
  };

  // Delegasi untuk konten dinamis (dipasang sekali).
  on(view, 'input', (event) => {
    const target = event.target;
    if (!target || target.id !== 'cari-praktikan' || state.view !== 'kelas') return;
    state.query = target.value;
    scheduleSearchAnnounce(refresh());
  });
  on(view, 'change', (event) => {
    const target = event.target;
    if (!target || target.id !== 'urutkan' || state.view !== 'kelas') return;
    if (isValidSort(target.value)) {
      state.sort = target.value;
      refresh();
    } else {
      target.value = state.sort;
    }
  });
  on(view, 'click', (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    if (target.closest('[data-action="muat-ulang"]')) {
      win.location.reload();
      return;
    }
    if (target.closest('[data-action="hapus-pencarian"]') && state.view === 'kelas') {
      state.query = '';
      const input = view.querySelector('#cari-praktikan');
      if (input) input.value = '';
      scheduleSearchAnnounce(refresh());
      if (input) input.focus();
    }
  });

  const handleRoute = () => {
    if (destroyed) return;
    const route = parseRoute(win.location.hash, config.kelas);
    const key = routeKey(route);
    if (key === currentKey) return;
    const initial = currentKey === null;
    currentKey = key;

    clearTimeout(liveTimer);
    state.view = route.view;
    state.activeClass = route.activeClass;
    state.query = ''; // pencarian direset di setiap perubahan route; sort dipertahankan

    let node;
    let announcement;
    if (route.view === 'dashboard') {
      node = renderDashboard(data, config, doc);
      announcement = 'Dashboard dibuka.';
    } else if (route.view === 'kelas') {
      node = renderClassPage({
        classId: route.activeClass,
        students: data[route.activeClass],
        config,
        sort: state.sort,
        query: '',
      }, doc);
      announcement = `Kelas ${route.activeClass} dibuka. Menampilkan semua ${data[route.activeClass].length} praktikan.`;
    } else {
      node = renderNotFound(route.reason, config, doc);
      announcement = route.reason === 'kelas' ? 'Kelas tidak ditemukan.' : 'Halaman tidak ditemukan.';
    }

    view.replaceChildren(node);
    updateNav(navRefs, route);
    setMenuOpen(navRefs, false);
    doc.title = getDocumentTitle(route, config);

    if (!initial) {
      const heading = view.querySelector('h1');
      if (heading) heading.focus();
      setLive(announcement);
    }
  };

  try {
    const configResult = validateAppConfig(config);
    if (!configResult.valid) {
      console.error('[nilai-praktikum] Konfigurasi tidak valid:', configResult.errors);
      view.replaceChildren(renderDataError(doc));
      doc.title = `Konfigurasi tidak valid — ${config?.namaSitus || 'Situs'}`;
      markReady();
      return api;
    }

    const result = validateStudentsByClass(data, config);
    if (!result.valid) {
      // Detail hanya di konsol (kelas dan baris), tidak pernah di UI dan tanpa isi data.
      console.error('[nilai-praktikum] Validasi data gagal:', result.errors);
      view.replaceChildren(renderDataError(doc));
      doc.title = `Data tidak dapat ditampilkan — ${config.namaSitus}`;
      markReady();
      return api;
    }

    navRefs = renderNav(config, doc);
    navRoot.replaceChildren(navRefs.nav);

    on(navRefs.toggle, 'click', () => setMenuOpen(navRefs, !isMenuOpen(navRefs)));
    on(navRefs.menu, 'click', (event) => {
      if (event.target && typeof event.target.closest === 'function' && event.target.closest('a')) {
        setMenuOpen(navRefs, false);
      }
    });
    on(doc, 'click', (event) => {
      if (isMenuOpen(navRefs) && !navRefs.wrapper.contains(event.target)) setMenuOpen(navRefs, false);
    });
    on(doc, 'keydown', (event) => {
      if (event.key === 'Escape' && isMenuOpen(navRefs)) {
        setMenuOpen(navRefs, false);
        navRefs.toggle.focus();
      }
    });
    on(win, 'hashchange', handleRoute);

    handleRoute();
    markReady();
  } catch (error) {
    console.error('[nilai-praktikum] Inisialisasi gagal.', error);
    showFatal();
  }

  return api;
}

if (import.meta.env.MODE !== 'test') {
  initApp();
}
