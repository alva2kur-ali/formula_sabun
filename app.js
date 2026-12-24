const STORAGE_KEY = 'formubot_gas_url';
const CODE_STORAGE_KEY = 'formubot_donation_code';
const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbyXYEuACvuYVR-s3dFJq2oOHVU8vIKRET-JMuR1Rfx3cjmWdhy2Yu2H_1daVUdVfQ0Fkg/exec';

let currentFormula = null;
let cachedItems = [];

const el = (id) => document.getElementById(id);

function getGasUrl() {
  return (localStorage.getItem(STORAGE_KEY) || DEFAULT_GAS_URL).trim();
}

function getSelectedTier() {
  return document.querySelector('input[name="kualitas"]:checked')?.value || 'Standar';
}

function updateDonationGateUI() {
  const tier = getSelectedTier();
  const box = el('donationBox');
  const info = el('donationInfo');
  const input = el('kodeDonasiInput');
  if (!input.value) {
    input.value = localStorage.getItem(CODE_STORAGE_KEY) || '';
  }

  if (tier === 'Standar') {
    box.classList.add('hidden');
  } else if (tier === 'Semi Premium') {
    box.classList.remove('hidden');
    info.textContent = 'Akses Semi Premium dikunci: donasi Rp 5.000 lalu masukkan kode donasi.';
  } else {
    box.classList.remove('hidden');
    info.textContent = 'Akses Premium dikunci: donasi Rp 10.000 lalu masukkan kode donasi.';
  }
}

document.querySelectorAll('input[name="kualitas"]').forEach((r) => {
  r.addEventListener('change', updateDonationGateUI);
});
updateDonationGateUI();

function setStatus(msg, type) {
  const b = el('statusBadge');
  b.textContent = msg;
  b.className = 'px-3 py-1.5 rounded-full text-xs font-semibold border ';
  if (type === 'loading') b.className += 'bg-yellow-950/90 border-yellow-400 text-yellow-200';
  else if (type === 'error') b.className += 'bg-red-950 border-red-500 text-red-200';
  else b.className += 'bg-teal-950 border-yellow-400/70 text-yellow-200';
}

function showError(msg) {
  const box = el('errorBox');
  if (!msg) {
    box.classList.add('hidden');
    box.textContent = '';
  } else {
    box.classList.remove('hidden');
    box.textContent = msg;
  }
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

async function postGas(payload) {
  const url = getGasUrl();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow'
  });
  const text = await res.text();
  try { return JSON.parse(text); } catch (_) {
    throw new Error('Respons GAS bukan JSON valid. Pastikan akses deployment = Anyone.');
  }
}

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    ['create', 'list', 'settings'].forEach((t) => el('tab-' + t).classList.toggle('hidden', t !== tab));
    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.className = 'nav-btn text-left px-3.5 py-2.5 rounded-xl text-sm font-semibold text-teal-100 hover:bg-teal-900/70 border border-transparent';
    });
    btn.className = 'nav-btn text-left px-3.5 py-2.5 rounded-xl text-sm font-bold bg-teal-700/85 text-yellow-300 border border-yellow-400/70';
    if (tab === 'list') loadHistory();
    if (tab === 'settings') el('gasUrlInput').value = getGasUrl();
  });
});

el('btnSaveUrl').addEventListener('click', () => {
  const val = el('gasUrlInput').value.trim();
  if (!val) return showError('URL tidak boleh kosong.');
  localStorage.setItem(STORAGE_KEY, val);
  showError('');
  setStatus('URL tersimpan', 'ok');
});

el('btnTestUrl').addEventListener('click', async () => {
  showError('');
  setStatus('Menguji koneksi...', 'loading');
  try {
    const res = await fetch(getGasUrl());
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Gagal terhubung.');
    setStatus('Terhubung v' + (json.version || '2.0'), 'ok');
  } catch (e) {
    setStatus('Koneksi gagal', 'error');
    showError(e.message);
  }
});

el('btnVerifyCode').addEventListener('click', async () => {
  const kualitas = getSelectedTier();
  const kodeDonasi = el('kodeDonasiInput').value.trim().toUpperCase();
  showError('');
  if (!kodeDonasi) return showError('Masukkan kode donasi terlebih dahulu.');

  setStatus('Memverifikasi kode...', 'loading');
  try {
    const json = await postGas({ action: 'verify_license', kualitas, kodeDonasi });
    if (!json.ok) throw new Error(json.error);
    localStorage.setItem(CODE_STORAGE_KEY, kodeDonasi);
    setStatus('Kode valid (' + json.maxTier + ')', 'ok');
  } catch (e) {
    setStatus('Kode ditolak', 'error');
    showError(e.message);
  }
});

el('btnGenerate').addEventListener('click', async () => {
  const jenis = el('jenisInput').value.trim();
  const bahan = el('bahanInput').value.trim();
  const batch = el('batchInput').value;
  const satuan = el('satuanInput').value;
  const kualitas = getSelectedTier();
  const kodeDonasi = el('kodeDonasiInput').value.trim().toUpperCase();

  showError('');
  if (!jenis || !bahan) return showError('Lengkapi Jenis Formula dan daftar Bahan terlebih dahulu.');
  if (kualitas !== 'Standar' && !kodeDonasi) {
    return showError('Tier ' + kualitas + ' memerlukan kode donasi.');
  }

  el('btnGenerate').disabled = true;
  el('btnGenerate').textContent = '⏳ Memproses AI...';
  setStatus('Menghitung takaran AI...', 'loading');

  try {
    if (kodeDonasi) localStorage.setItem(CODE_STORAGE_KEY, kodeDonasi);
    const json = await postGas({ action: 'generate_formula', jenis, bahan, kualitas, kodeDonasi, batch, satuan });
    if (!json.ok) throw new Error(json.error || 'Gagal memproses formula.');

    currentFormula = json.data;
    renderFormula(currentFormula);
    el('btnDownloadWord').disabled = false;
    setStatus('Berhasil (' + (json.tier || kualitas) + ')', 'ok');
  } catch (err) {
    setStatus('Akses ditolak / error', 'error');
    showError(err.message);
  } finally {
    el('btnGenerate').disabled = false;
    el('btnGenerate').textContent = '🚀 SUBMIT KE AI FORMULA';
  }
});

function renderFormula(f) {
  const surf = getSurfactantSummary(f);
  const rows = (f.komposisi || []).map((k, idx) => `
    <tr class="border-b border-yellow-400/15">
      <td class="p-2">${idx + 1}</td>
      <td class="p-2 font-semibold text-yellow-200">${escapeHtml(k.bahan)}</td>
      <td class="p-2 text-teal-100/90">${escapeHtml(k.fungsi)}</td>
      <td class="p-2 text-right">${escapeHtml(cleanPercentText(k.persen))}%</td>
      <td class="p-2 text-right font-bold text-yellow-300">${escapeHtml(k.takaran)}</td>
    </tr>
  `).join('');

  const steps = (f.langkah_pencampuran || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const notes = (f.catatan_keamanan || []).map((n) => `<li>${escapeHtml(n)}</li>`).join('');

  el('resultArea').innerHTML = `
    <div class="p-3 rounded-xl bg-[#042f2e]/95 border border-yellow-400/45 space-y-1">
      <div class="text-base font-extrabold text-yellow-300">${escapeHtml(f.nama_formula || f.jenis)}</div>
      <div class="text-xs text-teal-100">
        Tier: <b>${escapeHtml(f.kualitas)}</b> • Batch: <b>${escapeHtml(f.total_batch)}</b> • Estimasi pH: <b>${escapeHtml(f.estimasi_ph)}</b>
      </div>
      <div class="text-xs opacity-90">${escapeHtml(f.karakteristik || '')}</div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div class="p-3 rounded-xl bg-teal-950/90 border border-yellow-400/50">
        <div class="text-[11px] uppercase tracking-wide text-yellow-300 font-bold">Surfaktan Aktif (Estimasi)</div>
        <div class="text-xl font-black text-white mt-0.5">${escapeHtml(surf.activePercent)}%</div>
        <div class="text-[11px] text-teal-200/80">Bahan: ${escapeHtml(surf.names)}</div>
      </div>
      <div class="p-3 rounded-xl bg-red-950/75 border border-red-400/55">
        <div class="text-[11px] uppercase tracking-wide text-yellow-300 font-bold">Porsi Bahan Surfaktan</div>
        <div class="text-xl font-black text-yellow-200 mt-0.5">${escapeHtml(surf.formulaPercent)}%</div>
        <div class="text-[11px] text-red-100/85">Total komposisi sebelum air/bahan aktif</div>
      </div>
    </div>

    <div class="overflow-x-auto">
      <table class="w-full text-xs border-collapse">
        <thead>
          <tr class="bg-[#042f2e] text-yellow-300 border-b border-yellow-400/40">
            <th class="p-2 text-left">No</th>
            <th class="p-2 text-left">Bahan</th>
            <th class="p-2 text-left">Fungsi</th>
            <th class="p-2 text-right">%</th>
            <th class="p-2 text-right">Takaran</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <div class="space-y-1">
      <div class="font-bold text-xs text-yellow-300">LANGKAH PENCAMPURAN:</div>
      <ol class="list-decimal pl-5 text-xs space-y-1">${steps}</ol>
    </div>

    <div class="p-2.5 rounded-xl bg-red-950/80 border border-red-500/55 space-y-1">
      <div class="font-bold text-xs text-yellow-300">CATATAN KEAMANAN:</div>
      <ul class="list-disc pl-5 text-xs text-red-100 space-y-0.5">${notes}</ul>
    </div>
  `;
}

async function loadHistory() {
  showError('');
  setStatus('Memuat riwayat...', 'loading');
  try {
    const json = await postGas({ action: 'list' });
    if (!json.ok) throw new Error(json.error);
    cachedItems = json.items || [];
    const tbody = el('historyBody');
    if (!cachedItems.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="p-4 text-center opacity-60">Belum ada formula tersimpan.</td></tr>';
    } else {
      tbody.innerHTML = cachedItems.map((it) => `
        <tr class="hover:bg-teal-900/45">
          <td class="p-2.5 font-mono text-[11px] text-yellow-200">${escapeHtml(it.id)}</td>
          <td class="p-2.5 font-bold text-white">${escapeHtml(it.jenis)}</td>
          <td class="p-2.5"><span class="px-2 py-0.5 rounded-full bg-teal-800 border border-yellow-400/50 text-yellow-200 text-[10px] font-bold">${escapeHtml(it.kualitas)}</span></td>
          <td class="p-2.5">${escapeHtml(it.batch)}</td>
          <td class="p-2.5 flex flex-wrap gap-1.5">
            <button onclick="viewItem('${escapeHtml(it.id)}')" class="px-2 py-1 rounded bg-teal-600 text-yellow-200 font-bold">Lihat</button>
            <button onclick="editItem('${escapeHtml(it.id)}')" class="px-2 py-1 rounded bg-yellow-400 text-[#042f2e] font-bold">Edit</button>
            <button onclick="deleteItem('${escapeHtml(it.id)}')" class="px-2 py-1 rounded bg-red-600 text-white font-bold">Hapus</button>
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

el('btnRefreshList').addEventListener('click', loadHistory);

window.viewItem = function(id) {
  const it = cachedItems.find((x) => x.id === id);
  if (!it || !it.formula) return;
  currentFormula = it.formula;
  renderFormula(currentFormula);
  el('btnDownloadWord').disabled = false;
  document.querySelector('[data-tab="create"]').click();
};

window.editItem = async function(id) {
  const it = cachedItems.find((x) => x.id === id);
  if (!it) return;
  const newJenis = prompt('Ubah Jenis Formula:', it.jenis);
  if (!newJenis) return;
  const newKualitas = prompt('Ubah Kualitas (Standar / Semi Premium / Premium):', it.kualitas) || it.kualitas;
  try {
    setStatus('Menyimpan perubahan...', 'loading');
    const json = await postGas({ action: 'update_formula', id, jenis: newJenis, kualitas: newKualitas });
    if (!json.ok) throw new Error(json.error);
    await loadHistory();
  } catch (e) {
    showError(e.message);
  }
};

window.deleteItem = async function(id) {
  if (!confirm('Hapus formula ' + id + ' dari Google Sheets?')) return;
  try {
    setStatus('Menghapus data...', 'loading');
    const json = await postGas({ action: 'delete_formula', id });
    if (!json.ok) throw new Error(json.error);
    await loadHistory();
  } catch (e) {
    showError(e.message);
  }
};

el('btnDownloadWord').addEventListener('click', () => {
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
          xmlns="[http://www.w3.org/TR/REC-html40](http://www.w3.org/TR/REC-html40)">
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
      <ol>${(f.langkah_pencampuran || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ol>
      <h3>Catatan Keamanan</h3>
      <ul>${(f.catatan_keamanan || []).map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>
      <hr style="margin-top:18px;border:none;border-top:1px solid #000;" />
      <p style="margin-top:10px;">
        <b>Pengumuman:</b> Bila berminat ingin <b>115 Formula Kimia</b>, klik link berikut ini:
        <a href="[https://lynk.id/alvaya](https://lynk.id/alvaya)" style="color:#0000ee;text-decoration:underline;">[https://lynk.id/alvaya](https://lynk.id/alvaya)</a>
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
});
