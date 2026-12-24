(function () {
  'use strict';

  const STORAGE_KEY = 'formubot_gas_url';
  const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbxmTJL8z4GBid9CIooV7DXcXsvedI3aj27kCqGLoLOjS8-q5-ylYSiQvdvVUOdsbA7cAw/exec';
  const DANA_NUMBER = '6281394119545';

  let currentFormula = null;
  let cachedItems = [];
  let isGenerating = false;

  const el = (id) => document.getElementById(id);

  function setStatus(msg, type) {
    const b = el('statusBadge');
    if (!b) return;
    b.textContent = msg;
    b.style.borderColor = type === 'error' ? '#ef4444' : type === 'loading' ? '#facc15' : '#2dd4bf';
  }

  function showError(msg) {
    const box = el('errorBox');
    if (!box) return;
    if (!msg) {
      box.classList.add('hidden');
      box.textContent = '';
    } else {
      box.classList.remove('hidden');
      box.textContent = msg;
    }
  }

  function getGasUrl() {
    try {
      return (localStorage.getItem(STORAGE_KEY) || DEFAULT_GAS_URL).trim();
    } catch (_) {
      return DEFAULT_GAS_URL;
    }
  }

  function getSelectedTier() {
    const r = document.querySelector('input[name="kualitas"]:checked');
    return r ? r.value : 'Standar';
  }

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function cleanPct(v) {
    const n = parseFloat(String(v || '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
    return Number.isNaN(n) ? (String(v || '').replace(/%+/g, '').trim() || '0') : String(n);
  }

  function getSurfactantSummary(f) {
    const list = Array.isArray(f && f.komposisi) ? f.komposisi : [];
    let sumFormula = 0;
    let sumActive = 0;
    const names = [];

    for (const k of list) {
      const hay = (String(k.bahan || '') + ' ' + String(k.fungsi || '')).toLowerCase();
      if (/(texapon|sles|sls|labs|labsa|capb|cocamidopropyl|mes|atinsoft|aos|surfaktan|surfactant|detergen|foam)/.test(hay)) {
        const pct = parseFloat(String(k.persen || '').replace(/[^0-9.,-]/g, '').replace(',', '.')) || 0;
        const factor = k.aktif_persen !== undefined && k.aktif_persen !== ''
          ? (parseFloat(String(k.aktif_persen).replace(/[^0-9.,-]/g, '').replace(',', '.')) || 0) / 100
          : (/texapon|sles/i.test(hay) ? 0.27 : /labs|labsa/i.test(hay) ? 0.9 : /capb/i.test(hay) ? 0.35 : 0.3);
        names.push(k.bahan);
        sumFormula += pct;
        sumActive += pct * factor;
      }
    }

    const aiActive = parseFloat(String((f && f.total_surfaktan_aktif_persen) || '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
    return {
      activePercent: (!Number.isNaN(aiActive) && aiActive > 0 ? aiActive : sumActive).toFixed(2),
      formulaPercent: sumFormula.toFixed(2),
      names: names.length ? names.join(', ') : '-'
    };
  }

  async function postGas(payload, timeoutMs) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), timeoutMs || 55000);
    try {
      const res = await fetch(getGasUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: ctrl.signal
      });
      const txt = await res.text();
      try {
        return JSON.parse(txt);
      } catch (_) {
        throw new Error('Respons GAS bukan JSON valid (cek deployment = Anyone).');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Koneksi timeout. Coba ulangi.');
      throw err;
    } finally {
      clearTimeout(tid);
    }
  }

  function switchTab(tab) {
    ['create', 'list', 'settings'].forEach((t) => {
      const sec = el('tab-' + t);
      if (sec) sec.classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (el('pageTitle')) {
      el('pageTitle').textContent = tab === 'list'
        ? 'RIWAYAT FORMULA CRUD'
        : tab === 'settings'
          ? 'KONFIGURASI KONEKSI GAS'
          : 'GENERATOR FORMULA SABUN AI';
    }
    if (tab === 'list') loadHistory();
    if (tab === 'settings' && el('gasUrlInput')) el('gasUrlInput').value = getGasUrl();
  }

  function renderFormula(f) {
    const surf = getSurfactantSummary(f);
    const rows = (f.komposisi || []).map((k, i) => `
      <tr>
        <td>${i + 1}</td>
        <td style="font-weight:700;color:#fef08a;">${esc(k.bahan)}</td>
        <td>${esc(k.fungsi)}</td>
        <td style="text-align:right;">${esc(cleanPct(k.persen))}%</td>
        <td style="text-align:right;font-weight:700;color:#facc15;">${esc(k.takaran)}</td>
      </tr>
    `).join('');

    el('resultArea').innerHTML = `
      <div style="padding:12px;border-radius:12px;background:rgba(4,47,46,0.95);border:1px solid rgba(250,204,21,0.45);margin-bottom:10px;">
        <div style="font-size:16px;font-weight:800;color:#fde047;">${esc(f.nama_formula || f.jenis)}</div>
        <div style="font-size:12px;color:#ccfbf1;margin-top:2px;">
          Kualitas: <b>${esc(f.kualitas)}</b> • Batch: <b>${esc(f.total_batch)}</b> • pH: <b>${esc(f.estimasi_ph)}</b>
        </div>
        <div style="font-size:12px;opacity:0.9;margin-top:4px;">${esc(f.karakteristik || '')}</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-bottom:10px;">
        <div style="padding:12px;border-radius:12px;background:rgba(4,47,46,0.92);border:1px solid rgba(250,204,21,0.5);">
          <div style="font-size:11px;font-weight:700;color:#fde047;">SURFAKTAN AKTIF (ESTIMASI)</div>
          <div style="font-size:20px;font-weight:900;margin-top:2px;">${esc(surf.activePercent)}%</div>
          <div style="font-size:11px;color:#99f6e4;">Bahan: ${esc(surf.names)}</div>
        </div>
        <div style="padding:12px;border-radius:12px;background:rgba(69,10,10,0.8);border:1px solid rgba(248,113,113,0.6);">
          <div style="font-size:11px;font-weight:700;color:#fde047;">PORSI BAHAN SURFAKTAN</div>
          <div style="font-size:20px;font-weight:900;color:#fef08a;margin-top:2px;">${esc(surf.formulaPercent)}%</div>
          <div style="font-size:11px;color:#fecaca;">Total komposisi sebelum air/bahan aktif</div>
        </div>
      </div>

      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>No</th><th>Bahan</th><th>Fungsi</th>
              <th style="text-align:right;">%</th><th style="text-align:right;">Takaran</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>

      <div style="margin-top:12px;">
        <div style="font-weight:700;font-size:12px;color:#fde047;">LANGKAH PENCAMPURAN:</div>
        <ol style="padding-left:20px;font-size:12px;margin:6px 0;">${(f.langkah_pencampuran || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol> </div>  <div style="padding:10px 12px;border-radius:10px;background:rgba(69,10,10,0.85);border:1px solid rgba(239,68,68,0.6);"> <div style="font-weight:700;font-size:12px;color:#fde047;">CATATAN KEAMANAN:</div> <ul style="padding-left:20px;font-size:12px;color:#fecaca;margin:6px 0;">${(f.catatan_keamanan \vert{}\vert{} []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      </div>
    `;
  }

  async function generate() {
    if (isGenerating) return;
    const jenis = (el('jenisInput')?.value || '').trim();
    const bahan = (el('bahanInput')?.value || '').trim();
    const batch = el('batchInput')?.value || '5';
    const satuan = el('satuanInput')?.value || 'Liter';
    const kualitas = getSelectedTier();

    showError('');
    if (!jenis || !bahan) return showError('Lengkapi Jenis Formula dan daftar Bahan terlebih dahulu.');

    isGenerating = true;
    const btn = el('btnGenerate');
    if (btn) btn.disabled = true;
    setStatus('Memproses AI...', 'loading');
    const t0 = Date.now();
    const ticker = setInterval(() => {
      if (btn) btn.textContent = `⏳ Memproses AI (${Math.floor((Date.now() - t0) / 1000)}d)...`;
    }, 500);

    try {
      const json = await postGas({ action: 'generate_formula', jenis, bahan, kualitas, batch, satuan }, 60000);
      if (!json.ok) throw new Error(json.error || 'Gagal memproses formula.');
      currentFormula = json.data;
      renderFormula(currentFormula);
      if (el('btnDownloadWord')) el('btnDownloadWord').disabled = false;
      setStatus('Berhasil', 'ok');
    } catch (e) {
      setStatus('Error', 'error');
      showError(e.message);
    } finally {
      clearInterval(ticker);
      isGenerating = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🚀 SUBMIT KE AI FORMULA';
      }
    }
  }

  async function loadHistory() {
    showError('');
    setStatus('Memuat riwayat...', 'loading');
    try {
      const json = await postGas({ action: 'list' }, 25000);
      if (!json.ok) throw new Error(json.error);
      cachedItems = json.items || [];
      const tbody = el('historyBody');
      if (!tbody) return;
      if (!cachedItems.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;opacity:0.65;">Belum ada data tersimpan.</td></tr>';
      } else {
        tbody.innerHTML = cachedItems.map((it) => `
          <tr>
            <td style="font-family:monospace;font-size:11px;color:#fef08a;">${esc(it.id)}</td>
            <td style="font-weight:700;">${esc(it.jenis)}</td>
            <td>${esc(it.kualitas)}</td>
            <td>${esc(it.batch)}</td>
            <td style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" data-act="view" data-id="${esc(it.id)}" class="btn-teal">Lihat</button>
              <button type="button" data-act="edit" data-id="${esc(it.id)}" class="btn-gold">Edit</button>
              <button type="button" data-act="delete" data-id="${esc(it.id)}" class="btn-red">Hapus</button>
            </td>
          </tr>
        `).join('');
      }
      setStatus('Riwayat (' + cachedItems.length + ')', 'ok');
    } catch (e) {
      setStatus('Gagal muat', 'error');
      showError(e.message);
    }
  }

  function downloadWord() {
    if (!currentFormula) return;
    const f = currentFormula;
    const surf = getSurfactantSummary(f);
    const rows = (f.komposisi || []).map((k, i) => `
      <tr>
        <td style="border:1px solid #000;padding:6px;text-align:center;">${i + 1}</td>
        <td style="border:1px solid #000;padding:6px;">${esc(k.bahan)}</td>
        <td style="border:1px solid #000;padding:6px;">${esc(k.fungsi)}</td>
        <td style="border:1px solid #000;padding:6px;text-align:right;">${esc(cleanPct(k.persen))}%</td>
        <td style="border:1px solid #000;padding:6px;text-align:right;"><b>${esc(k.takaran)}</b></td>
      </tr>
    `).join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8"><title>${esc(f.nama_formula || 'Formula')}</title></head>
      <body style="font-family:Arial,sans-serif;font-size:12pt;color:#000;">
        <h2 style="text-align:center;">${esc(f.nama_formula || f.jenis)}</h2>
        <p style="text-align:center;">Jenis: ${esc(f.jenis)} | Kualitas: ${esc(f.kualitas)} | Batch: ${esc(f.total_batch)} | pH: ${esc(f.estimasi_ph)}</p>
        <p><b>Surfaktan Aktif (Estimasi):</b> ${esc(surf.activePercent)}% (Bahan: ${esc(surf.names)})</p>
        <table style="width:100%;border-collapse:collapse;font-size:11pt;">
          <thead>
            <tr style="background:#e5e7eb;">
              <th style="border:1px solid #000;padding:6px;">No</th>
              <th style="border:1px solid #000;padding:6px;text-align:left;">Bahan</th>
              <th style="border:1px solid #000;padding:6px;text-align:left;">Fungsi</th>
              <th style="border:1px solid #000;padding:6px;text-align:right;">%</th>
              <th style="border:1px solid #000;padding:6px;text-align:right;">Takaran</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <h3>Langkah Pencampuran</h3>
        <ol>${(f.langkah_pencampuran || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol> <h3>Catatan Keamanan</h3> <ul>${(f.catatan_keamanan \vert{}\vert{} []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
        <hr style="margin-top:18px;border:none;border-top:1px solid #000;" />
        <p><b>Dukungan Sukarela:</b> Mari berdonasi seikhlasnya agar aplikasi ini tetap bisa dipergunakan dan dikembangkan. Donasi DANA: <b>${DANA_NUMBER}</b>.</p>
        <p><b>Pengumuman:</b> Bila berminat ingin <b>115 Formula Kimia</b>, klik link berikut ini: <a href="https://lynk.id/alvaya">https://lynk.id/alvaya</a></p>
      </body></html>
    `;

    const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = String(f.nama_formula || 'formula_sabun').replace(/[^a-zA-Z0-9_-]+/g, '_') + '.doc';
    a.click();
  }

  function saveUrl() {
    const val = (el('gasUrlInput')?.value || '').trim();
    if (!val) return showError('URL tidak boleh kosong.');
    try { localStorage.setItem(STORAGE_KEY, val); } catch (_) {}
    showError('');
    setStatus('URL tersimpan', 'ok');
  }

  async function testUrl() {
    showError('');
    setStatus('Menguji...', 'loading');
    try {
      const res = await fetch(getGasUrl());
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Gagal terhubung.');
      setStatus('Terhubung v' + (json.version || '4.0'), 'ok');
    } catch (e) {
      setStatus('Gagal', 'error');
      showError(e.message);
    }
  }

  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('button');
    if (!btn) return;
    if (btn.matches('.nav-btn[data-tab]')) return switchTab(btn.dataset.tab);

    const act = btn.dataset.act;
    const id = btn.dataset.id;
    if (!act || !id) return;
    const it = cachedItems.find((x) => x.id === id);
    if (!it) return;

    if (act === 'view' && it.formula) {
      currentFormula = it.formula;
      renderFormula(currentFormula);
      if (el('btnDownloadWord')) el('btnDownloadWord').disabled = false;
      switchTab('create');
    } else if (act === 'edit') {
      const jenis = prompt('Ubah Jenis Formula:', it.jenis);
      if (!jenis) return;
      const kualitas = prompt('Ubah Kualitas:', it.kualitas) || it.kualitas;
      try {
        setStatus('Menyimpan...', 'loading');
        const json = await postGas({ action: 'update_formula', id, jenis, kualitas }, 25000);
        if (!json.ok) throw new Error(json.error);
        await loadHistory();
      } catch (e) { showError(e.message); }
    } else if (act === 'delete') {
      if (!confirm('Hapus ' + id + '?')) return;
      try {
        setStatus('Menghapus...', 'loading');
        const json = await postGas({ action: 'delete_formula', id }, 25000);
        if (!json.ok) throw new Error(json.error);
        await loadHistory();
      } catch (e) { showError(e.message); }
    }
  });

  window.FormuBot = { generate, loadHistory, downloadWord, saveUrl, testUrl };
  document.addEventListener('DOMContentLoaded', () => setStatus('Sistem Siap', 'ok'));
  if (document.readyState !== 'loading') setStatus('Sistem Siap', 'ok');
})();
