/**
 * =====================================================================
 * FRONTEND: FORMU-BOT AI (GitHub Pages + Google Apps Script CRUD)
 * File: app.js (v3.1.0 - Tanpa Kode Donasi, Delegasi Event Aman)
 * =====================================================================
 */

const STORAGE_KEY = 'formubot_gas_url';
const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbyXYEuACvuYVR-s3dFJq2oOHVU8vIKRET-JMuR1Rfx3cjmWdhy2Yu2H_1daVUdVfQ0Fkg/exec';
const DANA_DONATION_NUMBER = '6281394119545';

let currentFormula = null;
let cachedItems = [];
let isGenerating = false;

const el = (id) => document.getElementById(id);

function getGasUrl() {
  try {
    return (localStorage.getItem(STORAGE_KEY) || DEFAULT_GAS_URL).trim();
  } catch (_) {
    return DEFAULT_GAS_URL;
  }
}

function getSelectedTier() {
  const checked = document.querySelector('input[name="kualitas"]:checked');
  return checked ? checked.value : 'Standar';
}

function setStatus(msg, type) {
  const b = el('statusBadge');
  if (!b) return;
  b.textContent = msg;
  if (type === 'loading') b.style.borderColor = '#facc15';
  else if (type === 'error') b.style.borderColor = '#ef4444';
  else b.style.borderColor = '#2dd4bf';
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

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanPercentText(v) {
  const num = parseFloat(String(v || '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
  if (!Number.isNaN(num)) return num.toString();
  return String(v || '').replace(/%+/g, '').trim() || '0';
}

function isSurfactantIngredient(name, func) {
  const hay = (String(name || '') + ' ' + String(func || '')).toLowerCase();
  return /(texapon|sles|sls|labs|labsa|capb|cocamidopropyl|mes|atinsoft|aos|surfaktan|surfactant|detergen|foam)/.test(hay);
}

function getSurfactantSummary(f) {
  const list = Array.isArray(f.komposisi) ? f.komposisi : [];
  let sumFormulaPercent = 0;
  let sumActivePercent = 0;
  const detected = [];

  for (const k of list) {
    const rawPct = parseFloat(String(k.persen || '').replace(/[^0-9.,-]/g, '').replace(',', '.')) || 0;
    if (isSurfactantIngredient(k.bahan, k.fungsi)) {
      detected.push(k.bahan);
      sumFormulaPercent += rawPct;
      const activeFactor = k.aktif_persen !== undefined && k.aktif_persen !== ''
        ? (parseFloat(String(k.aktif_persen).replace(/[^0-9.,-]/g, '').replace(',', '.')) || 0) / 100
        : (/texapon|sles/i.test(String(k.bahan || '')) ? 0.27 : /labs|labsa/i.test(String(k.bahan || '')) ? 0.9 : /capb/i.test(String(k.bahan || '')) ? 0.35 : 0.3);
      sumActivePercent += rawPct * activeFactor;
    }
  }

  const aiActive = parseFloat(String(f.total_surfaktan_aktif_persen || '').replace(/[^0-9.,-]/g, '').replace(',', '.'));
  const finalActive = !Number.isNaN(aiActive) && aiActive > 0 ? aiActive : sumActivePercent;

  return {
    activePercent: finalActive.toFixed(2),
    formulaPercent: sumFormulaPercent.toFixed(2),
    names: detected.length ? detected.join(', ') : '-'
  };
}

async function postGas(payload, timeoutMs = 45000) {
  const url = getGasUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch (_) {
      throw new Error('Respons GAS bukan JSON valid. Pastikan akses deployment = Anyone.');
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Koneksi ke Apps Script timeout. Coba ulangi.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function switchTab(tab) {
  ['create', 'list', 'settings'].forEach((t) => {
    const sec = el('tab-' + t);
    if (sec) sec.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const titleEl = el('pageTitle');
  if (titleEl) {
    titleEl.textContent = tab === 'list'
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
  const rows = (f.komposisi || []).map((k, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td style="font-weight:700;color:#fef08a;">${escapeHtml(k.bahan)}</td>
      <td>${escapeHtml(k.fungsi)}</td>
      <td style="text-align:right;">${escapeHtml(cleanPercentText(k.persen))}%</td>
      <td style="text-align:right;font-weight:700;color:#facc15;">${escapeHtml(k.takaran)}</td>
    </tr>
  `).join('');

  const steps = (f.langkah_pencampuran || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const notes = (f.catatan_keamanan || []).map((n) => `<li>${escapeHtml(n)}</li>`).join('');

  el('resultArea').innerHTML = `
    <div style="padding:12px;border-radius:12px;background:rgba(4,47,46,0.95);border:1px solid rgba(250,204,21,0.45);margin-bottom:10px;">
      <div style="font-size:16px;font-weight:800;color:#fde047;">${escapeHtml(f.nama_formula || f.jenis)}</div>
      <div style="font-size:12px;color:#ccfbf1;margin-top:2px;">
        Tier: <b>${escapeHtml(f.kualitas)}</b> • Batch: <b>${escapeHtml(f.total_batch)}</b> • Estimasi pH: <b>${escapeHtml(f.estimasi_ph)}</b>
      </div>
      <div style="font-size:12px;opacity:0.9;margin-top:4px;">${escapeHtml(f.karakteristik || '')}</div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-bottom:10px;">
      <div style="padding:12px;border-radius:12px;background:rgba(4,47,46,0.92);border:1px solid rgba(250,204,21,0.5);">
        <div style="font-size:11px;font-weight:700;color:#fde047;">SURFAKTAN AKTIF (ESTIMASI)</div>
        <div style="font-size:20px;font-weight:900;margin-top:2px;">${escapeHtml(surf.activePercent)}%</div>
        <div style="font-size:11px;color:#99f6e4;">Bahan: ${escapeHtml(surf.names)}</div>
      </div>
      <div style="padding:12px;border-radius:12px;background:rgba(69,10,10,0.8);border:1px solid rgba(248,113,113,0.6);">
        <div style="font-size:11px;font-weight:700;color:#fde047;">PORSI BAHAN SURFAKTAN</div>
        <div style="font-size:20px;font-weight:900;color:#fef08a;margin-top:2px;">${escapeHtml(surf.formulaPercent)}%</div>
        <div style="font-size:11px;color:#fecaca;">Total komposisi sebelum air/bahan aktif</div>
      </div>
    </div>

    <div style="overflow-x:auto;">
      <table>
        <thead>
          <tr>
            <th>No</th>
            <th>Bahan</th>
            <th>Fungsi</th>
            <th style="text-align:right;">%</th>
            <th style="text-align:right;">Takaran</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <div style="margin-top:12px;">
      <div style="font-weight:700;font-size:12px;color:#fde047;">LANGKAH PENCAMPURAN:</div>
      <ol style="padding-left:20px;font-size:12px;margin:6px 0;">${steps}</ol>
    </div>

    <div style="padding:10px 12px;border-radius:10px;background:rgba(69,10,10,0.85);border:1px solid rgba(239,68,68,0.6);">
      <div style="font-weight:700;font-size:12px;color:#fde047;">CATATAN KEAMANAN:</div>
      <ul style="padding-left:20px;font-size:12px;color:#fecaca;margin:6px 0;">${notes}</ul>
    </div>
  `;
}

async function loadHistory() {
  showError('');
  setStatus('Memuat riwayat...', 'loading');
  try {
    const json = await postGas({ action: 'list' }, 25000);
    if (!json.ok) throw new Error(json.error);
    cachedItems = json.items || [];
    const tbody = el('historyBody');
    if (!cachedItems.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;opacity:0.65;">Belum ada formula tersimpan.</td></tr>';
    } else {
      tbody.innerHTML = cachedItems.map((it) => `
        <tr>
          <td style="font-family:monospace;font-size:11px;color:#fef08a;">${escapeHtml(it.id)}</td>
          <td style="font-weight:700;">${escapeHtml(it.jenis)}</td>
          <td>${escapeHtml(it.kualitas)}</td>
          <td>${escapeHtml(it.batch)}</td>
          <td style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" data-action="view" data-id="${escapeHtml(it.id)}" class="btn-teal">Lihat</button>
            <button type="button" data-action="edit" data-id="${escapeHtml(it.id)}" class="btn-gold">Edit</button>
            <button type="button" data-action="delete" data-id="${escapeHtml(it.id)}" class="btn-red">Hapus</button>
          </td>
        </tr>
      `).join('');
    }
    setStatus('Riwayat siap (' + cachedItems.length + ')', 'ok');
  } catch (e) {
    setStatus('Gagal muat riwayat', 'error');
    showError(e.message);
  }
}

async function handleGenerate() {
  if (isGenerating) return;
  const jenis = el('jenisInput').value.trim();
  const bahan = el('bahanInput').value.trim();
  const batch = el('batchInput').value;
  const satuan = el('satuanInput').value;
  const kualitas = getSelectedTier();

  showError('');
  if (!jenis || !bahan) return showError('Lengkapi Jenis Formula dan daftar Bahan terlebih dahulu.');

  isGenerating = true;
  const btn = el('btnGenerate');
  btn.disabled = true;
  setStatus('Menghitung takaran AI...', 'loading');

  const t0 = Date.now();
  const ticker = setInterval(() => {
    btn.textContent = `⏳ Memproses AI (${Math.floor((Date.now() - t0) / 1000)}d)...`;
  }, 500);

  try {
    const json = await postGas({ action: 'generate_formula', jenis, bahan, kualitas, batch, satuan }, 55000);
    if (!json.ok) throw new Error(json.error || 'Gagal memproses formula.');

    currentFormula = json.data;
    renderFormula(currentFormula);
    el('btnDownloadWord').disabled = false;
    setStatus('Berhasil (' + (json.tier || kualitas) + ')', 'ok');
  } catch (err) {
    setStatus('Terjadi error', 'error');
    showError(err.message);
  } finally {
    clearInterval(ticker);
    isGenerating = false;
    btn.disabled = false;
    btn.textContent = '🚀 SUBMIT KE AI FORMULA';
  }
}

function handleDownloadWord() {
  if (!currentFormula) return;
  const f = currentFormula;
  const surf = getSurfactantSummary(f);
  const rows = (f.komposisi || []).map((k, i) => `
    <tr>
      <td style="border:1px solid #000;padding:6px;text-align:center;">${i + 1}</td>
      <td style="border:1px solid #000;padding:6px;">${escapeHtml(k.bahan)}</td>
      <td style="border:1px solid #000;padding:6px;">${escapeHtml(k.fungsi)}</td>
      <td style="border:1px solid #000;padding:6px;text-align:right;">${escapeHtml(cleanPercentText(k.persen))}%</td>
      <td style="border:1px solid #000;padding:6px;text-align:right;"><b>${escapeHtml(k.takaran)}</b></td>
    </tr>
  `).join('');

  const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8"><title>${escapeHtml(f.nama_formula || 'Formula')}</title></head>
    <body style="font-family:Arial,sans-serif;font-size:12pt;color:#000;">
      <h2 style="text-align:center;margin-bottom:4px;">${escapeHtml(f.nama_formula || f.jenis)}</h2>
      <p style="text-align:center;margin-top:0;">
        Jenis: ${escapeHtml(f.jenis)} | Kualitas: ${escapeHtml(f.kualitas)} | Batch: ${escapeHtml(f.total_batch)} | pH: ${escapeHtml(f.estimasi_ph)}
      </p>
      <p><b>Surfaktan Aktif (Estimasi):</b> ${escapeHtml(surf.activePercent)}% (Bahan: ${escapeHtml(surf.names)})</p>
      <p><b>Karakteristik:</b> ${escapeHtml(f.karakteristik || '-')}</p>
      <table style="width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;">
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
      <ol>${(f.langkah_pencampuran || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol> <h3>Catatan Keamanan</h3> <ul>${(f.catatan_keamanan \vert{}\vert{} []).map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>
      <hr style="margin-top:18px;border:none;border-top:1px solid #000;" />
      <p style="margin-top:10px;">
        <b>Dukungan Sukarela:</b> Mari berdonasi seikhlasnya agar aplikasi ini tetap bisa dipergunakan dan dikembangkan. Donasi DANA: <b>${DANA_DONATION_NUMBER}</b>.
      </p>
      <p>
        <b>Pengumuman:</b> Bila berminat ingin <b>115 Formula Kimia</b>, klik link berikut ini:
        <a href="https://lynk.id/alvaya" style="color:#0000ee;text-decoration:underline;">https://lynk.id/alvaya</a>
      </p>
    </body>
    </html>
  `;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  const a = document.createElement('a');
  const safeName = String(f.nama_formula || 'formula_sabun').replace(/[^a-zA-Z0-9_-]+/g, '_');
  a.href = URL.createObjectURL(blob);
  a.download = safeName + '.doc';
  a.click();
}

document.addEventListener('click', async (ev) => {
  const target = ev.target.closest('button');
  if (!target) return;

  if (target.matches('.nav-btn[data-tab]')) {
    switchTab(target.dataset.tab);
    return;
  }

  if (target.id === 'btnGenerate') {
    await handleGenerate();
    return;
  }

  if (target.id === 'btnDownloadWord') {
    handleDownloadWord();
    return;
  }

  if (target.id === 'btnRefreshList') {
    await loadHistory();
    return;
  }

  if (target.id === 'btnSaveUrl') {
    const val = (el('gasUrlInput')?.value || '').trim();
    if (!val) return showError('URL tidak boleh kosong.');
    try { localStorage.setItem(STORAGE_KEY, val); } catch (_) {}
    showError('');
    setStatus('URL tersimpan', 'ok');
    return;
  }

  if (target.id === 'btnTestUrl') {
    showError('');
    setStatus('Menguji koneksi...', 'loading');
    try {
      const res = await fetch(getGasUrl());
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Gagal terhubung.');
      setStatus('Terhubung v' + (json.version || '3.1'), 'ok');
    } catch (e) {
      setStatus('Koneksi gagal', 'error');
      showError(e.message);
    }
    return;
  }

  const rowAction = target.dataset.action;
  const rowId = target.dataset.id;
  if (!rowAction || !rowId) return;

  const it = cachedItems.find((x) => x.id === rowId);
  if (!it) return;

  if (rowAction === 'view') {
    if (!it.formula) return;
    currentFormula = it.formula;
    renderFormula(currentFormula);
    el('btnDownloadWord').disabled = false;
    switchTab('create');
  } else if (rowAction === 'edit') {
    const newJenis = prompt('Ubah Jenis Formula:', it.jenis);
    if (!newJenis) return;
    const newKualitas = prompt('Ubah Kualitas (Standar / Semi Premium / Premium):', it.kualitas) || it.kualitas;
    try {
      setStatus('Menyimpan perubahan...', 'loading');
      const json = await postGas({ action: 'update_formula', id: rowId, jenis: newJenis, kualitas: newKualitas }, 25000);
      if (!json.ok) throw new Error(json.error);
      await loadHistory();
    } catch (e) {
      showError(e.message);
    }
  } else if (rowAction === 'delete') {
    if (!confirm('Hapus formula ' + rowId + ' dari Google Sheets?')) return;
    try {
      setStatus('Menghapus data...', 'loading');
      const json = await postGas({ action: 'delete_formula', id: rowId }, 25000);
      if (!json.ok) throw new Error(json.error);
      await loadHistory();
    } catch (e) {
      showError(e.message);
    }
  }
});
