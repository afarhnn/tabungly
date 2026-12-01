"""ux-check.py — verifikasi fungsional perbaikan UX (audit A-E)."""
import json
from playwright.sync_api import sync_playwright
res = {}
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True,
                        proxy={'server': 'http://127.0.0.1:18080', 'bypass': '127.0.0.1,localhost'}, ignore_https_errors=True)
    ctx.add_init_script("localStorage.setItem('moneylog_token', 'qa-token')")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:90]))
    pg.goto('http://127.0.0.1:8931/app/', wait_until='domcontentloaded'); pg.wait_for_timeout(2200)
    # 1) Dialog keluar
    pg.evaluate("showApp('profile')"); pg.wait_for_timeout(500)
    pg.click('#btn-logout'); pg.wait_for_timeout(400)
    res['logout_dialog'] = pg.evaluate("""() => {
      const m = document.querySelector('#modal');
      const ok = document.querySelector('#modal-ok');
      return { terlihat: !m.classList.contains('hidden'), judul: document.querySelector('#modal-title').textContent,
               tombol: ok.textContent, kelas: ok.className };
    }""")
    pg.click('#modal-cancel'); pg.wait_for_timeout(300)
    res['logout_batal_tetap_masuk'] = pg.evaluate("() => !document.querySelector('#modal').classList.contains('hidden') === false && !!localStorage.getItem('moneylog_token')")
    # 2) Tanggal maks form transaksi
    res['tanggal'] = pg.evaluate("""() => {
      const i = document.querySelector('#form-tx [name="date"]');
      return { max: i ? i.max : null, hariIni: new Date().toLocaleDateString('en-CA') };
    }""")
    # 3) Penjaga kirim ganda: submit form dompet -> tombol nonaktif sesaat
    res['anti_dobel'] = pg.evaluate("""() => {
      const f = document.querySelector('#form-wallet');
      const btn = f.querySelector('button[type="submit"]');
      f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      return { disabled: btn.disabled, label: btn.textContent };
    }""")
    # 4) Petunjuk avatar
    res['petunjuk_avatar'] = pg.evaluate("""() => {
      const els = [...document.querySelectorAll('#view-profile p')];
      return els.some(e => e.textContent.includes('Ketuk foto profil'));
    }""")
    res['console_errors'] = errs
    b.close()
print(json.dumps(res, indent=1, ensure_ascii=False))
