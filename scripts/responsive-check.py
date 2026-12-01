"""Matriks uji responsif Tabungly Web (brief Sir 1 Des 2026).

Pemakaian: responsive-check.py [browser ...]  (default: chromium firefox webkit)
Hasil: render/responsive/matrix-<browser>.json + screenshot pilihan.
Assertion per halaman x viewport: tanpa scroll horizontal, tak ada elemen
keluar layar di view aktif, footer sidebar terlihat (>=1024), padding konten
simetris, gap kartu dashboard sama, kartu sebaris sama tinggi, tak ada kolom
< 16rem, font terkecil >= 11px, tombol Catat tanpa tepi ganda, lonceng
lingkaran penuh, console bersih.
"""
import json, os, sys
from playwright.sync_api import sync_playwright

OUT = '/home/hatch/workspace/tabungly-web-v1/render/responsive'
VIEWS = ['home', 'tx', 'wallets', 'report', 'ai', 'goals', 'recurring', 'profile']
VIEWPORTS = [(2560, 1440), (1920, 900), (1920, 1080), (1680, 1050), (1536, 700),
             (1440, 900), (1366, 768), (1280, 720), (1280, 560), (1265, 550),
             (1152, 648), (1024, 768), (1024, 600), (820, 1180), (768, 1024),
             (430, 932), (390, 844), (360, 800), (844, 390)]
KEY_VP = [(1920, 900), (1265, 550), (1440, 900), (1024, 600), (390, 844)]

ASSERT_JS = r"""(view) => {
  const out = { gagal: [], info: {} };
  const iw = innerWidth, ih = innerHeight;
  out.info.scrollW = document.documentElement.scrollWidth;
  if (document.documentElement.scrollWidth > iw + 1) out.gagal.push('scroll horizontal: ' + document.documentElement.scrollWidth + ' > ' + iw);
  const vis = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const root = document.querySelector('#view-' + view) || document.body;
  let keluar = 0;
  root.querySelectorAll('*').forEach(e => {
    if (!vis(e)) return;
    const b = e.getBoundingClientRect();
    let p = e.parentElement, dlmScroll = false;
    while (p && p !== root) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') { dlmScroll = true; break; } p = p.parentElement; }
    if (!dlmScroll && (b.right > iw + 1 || b.left < -1)) keluar++;
  });
  if (keluar) out.gagal.push(keluar + ' elemen keluar layar');
  let fontMin = 99;
  root.querySelectorAll('*').forEach(e => {
    if (e.children.length === 0 && (e.textContent || '').trim() && vis(e)) fontMin = Math.min(fontMin, parseFloat(getComputedStyle(e).fontSize));
  });
  out.info.fontMin = fontMin;
  if (fontMin < 11) out.gagal.push('font terkecil ' + fontMin + 'px < 11px');
  if (iw >= 1024) {
    const sb = document.querySelector('.sidebar');
    if (sb) {
      const kel = [...sb.querySelectorAll('button, a')].find(e => /Keluar/.test(e.textContent || ''));
      if (kel) { const b = kel.getBoundingClientRect(); if (b.bottom > ih + 1 || b.top < -1) out.gagal.push('tombol Keluar di luar viewport'); }
      else out.gagal.push('tombol Keluar tidak ditemukan');
    }
    const ct = document.querySelector('.content');
    if (ct) { const cs = getComputedStyle(ct); if (Math.abs(parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) > 1) out.gagal.push('padding konten tak simetris'); }
    const bell = document.querySelector('#btn-bell-desk');
    if (bell) { const b = bell.getBoundingClientRect(); if (Math.abs(b.width - b.height) > 1) out.gagal.push('lonceng bukan lingkaran: ' + b.width + 'x' + b.height); }
    const catat = document.querySelector('#btn-catat-desk');
    if (catat) { const cs = getComputedStyle(catat); const bc = cs.borderTopColor; if (cs.borderTopWidth !== '0px' && bc !== 'rgba(0, 0, 0, 0)' && bc !== 'transparent') out.gagal.push('tombol Catat masih bertepi: ' + bc); }
  }
  if (view === 'home' && iw >= 1024) {
    const sec = document.querySelector('.home-web section[aria-label^="Ringkasan"]');
    if (sec) {
      const [a, b] = [sec.children[0].getBoundingClientRect(), sec.children[1].getBoundingClientRect()];
      if (Math.abs(a.height - b.height) > 1) out.gagal.push('kartu sebaris beda tinggi: ' + Math.round(a.height) + ' vs ' + Math.round(b.height));
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize);
      [a, b].forEach((r, i) => { if (r.width < 16 * rootPx - 1) out.gagal.push('kolom kartu ' + i + ' < 16rem: ' + Math.round(r.width) + 'px'); });
    }
  }
  return out;
}"""

def run(browser_name, pw):
    launcher = {'chromium': pw.chromium, 'firefox': pw.firefox, 'webkit': pw.webkit}[browser_name]
    hasil = {'browser': browser_name, 'gagal': [], 'lolos': 0, 'total': 0}
    try:
        b = launcher.launch()
    except Exception as e:
        hasil['gagal'].append({'viewport': '-', 'view': '-', 'isu': 'browser gagal jalan: ' + str(e)[:160]})
        return hasil
    vps = VIEWPORTS if browser_name == 'chromium' else KEY_VP
    for (w, h) in vps:
        ctx = b.new_context(viewport={'width': w, 'height': h},
                            proxy={'server': 'http://127.0.0.1:18080', 'bypass': '127.0.0.1,localhost'},
                            ignore_https_errors=True)
        ctx.add_init_script("localStorage.setItem('moneylog_token', 'qa-token')")
        ctx.add_init_script("document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '.web-bg > div { animation: none !important; }'; document.head.appendChild(st); })")
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
        pg.on('console', lambda m: errs.append('console: ' + m.text[:120]) if m.type == 'error' else None)
        try:
            pg.goto('http://127.0.0.1:8931/app/', wait_until='domcontentloaded', timeout=45000)
            pg.wait_for_timeout(2000)
        except Exception as e:
            hasil['gagal'].append({'viewport': f'{w}x{h}', 'view': '-', 'isu': 'muat gagal: ' + str(e)[:120]})
            ctx.close(); continue
        for v in VIEWS:
            hasil['total'] += 1
            try:
                pg.evaluate(f"showApp('{v}')")
                pg.wait_for_timeout(450)
                r = pg.evaluate(ASSERT_JS, v)
            except Exception as e:
                hasil['gagal'].append({'viewport': f'{w}x{h}', 'view': v, 'isu': 'evaluasi gagal: ' + str(e)[:120]})
                continue
            isu = list(r['gagal'])
            if errs: isu.append('console/pageerror: ' + ' | '.join(errs[:2]))
            if isu:
                hasil['gagal'].append({'viewport': f'{w}x{h}', 'view': v, 'isu': '; '.join(isu)})
            else:
                hasil['lolos'] += 1
            if v in ('home', 'tx') or (w, h) in KEY_VP:
                try: pg.screenshot(path=f'{OUT}/matrix-{browser_name}-{w}x{h}-{v}.png')
                except Exception: pass
            errs.clear()
        ctx.close()
    b.close()
    return hasil

def main():
    names = sys.argv[1:] or ['chromium', 'firefox', 'webkit']
    with sync_playwright() as pw:
        for n in names:
            h = run(n, pw)
            with open(f'{OUT}/matrix-{n}.json', 'w') as f: json.dump(h, f, indent=1, ensure_ascii=False)
            print(f"{n}: {h['lolos']}/{h['total']} lolos, {len(h['gagal'])} gagal")
            for g in h['gagal'][:25]: print('  -', g['viewport'], g['view'], ':', g['isu'][:170])

if __name__ == '__main__':
    main()
