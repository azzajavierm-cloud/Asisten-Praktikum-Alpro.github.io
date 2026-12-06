import { afterEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { APP_CONFIG } from '../src/config.js';
import { parseRoute } from '../src/lib/router.js';
import { renderNav, updateNav } from '../src/ui/render.js';

describe('renderNav', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('menyediakan logo situs dan tautan ke semua kelas yang dikonfigurasi', () => {
    const dom = new JSDOM();
    vi.stubGlobal('document', dom.window.document);
    vi.stubGlobal('Node', dom.window.Node);

    const refs = renderNav(APP_CONFIG);

    expect(refs.brand.getAttribute('href')).toBe('#/');
    expect(refs.brand.textContent).toBe(APP_CONFIG.namaSitus);
    expect(refs.brand.querySelector('img').getAttribute('src')).toBe(`${import.meta.env.BASE_URL}logoProvicomCuy.png`);
    expect(refs.brand.querySelector('img').getAttribute('alt')).toBe('');
    expect(refs.nav.querySelector('#nav-dashboard')).toBeNull();
    expect([...refs.links].map(([id, link]) => [id, link.textContent, link.getAttribute('href')])).toEqual([
      ['A', 'Kelas A', '#/kelas/a'],
      ['B', 'Kelas B', '#/kelas/b'],
      ['C', 'Kelas C', '#/kelas/c'],
      ['D', 'Kelas D', '#/kelas/d'],
    ]);
    dom.window.close();
  });

  it('menandai item navbar sesuai rute aktif', () => {
    const dom = new JSDOM();
    vi.stubGlobal('document', dom.window.document);
    vi.stubGlobal('Node', dom.window.Node);
    const refs = renderNav(APP_CONFIG);

    updateNav(refs, parseRoute('#/'));
    expect(refs.brand.getAttribute('aria-current')).toBe('page');
    expect(refs.brand.dataset.active).toBe('true');

    updateNav(refs, parseRoute('#/kelas/c'));
    expect(refs.brand.hasAttribute('aria-current')).toBe(false);
    expect(refs.brand.dataset.active).toBe('false');
    expect(refs.links.get('C').getAttribute('aria-current')).toBe('page');
    expect(refs.links.get('C').dataset.active).toBe('true');
    expect(refs.links.get('A').hasAttribute('aria-current')).toBe(false);
    dom.window.close();
  });
});
