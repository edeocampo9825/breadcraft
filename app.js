// Clean Start State (No pre-checked steps or placeholder demo items)
const STORAGE_KEY = 'breadcraft_v11_data';

function parseExpiryDate(mmddyyyy) {
  if (!mmddyyyy) return null;
  const match = String(mmddyyyy).trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const month = parseInt(match[1], 10) - 1;
  const day = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  if (month < 0 || month > 11 || year < 1900) return null;
  const d = new Date(year, month, day);
  if (d.getDate() !== day || d.getMonth() !== month || d.getFullYear() !== year) return null;
  return d;
}

function getDaysUntilExpiry(item) {
  if (item.expiryDate) {
    const exp = parseExpiryDate(item.expiryDate);
    if (exp) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
    }
  }
  return typeof item.daysToExpiry === 'number' ? item.daysToExpiry : 30;
}


const UNIT_TO_GRAMS = {
  g: 1,
  kg: 1000,
  tbsp: 15,
  tsp: 5,
  pc: 1
};

const defaultState = {
  recipeTitle: '',
  currency: 'PHP',
  mode: 'manual',
  flourWeight: 1000,
  bakeLossPct: 0,
  yieldCount: 1,
  pieceWeight: 100,
  overhead: 0,
  packaging: 0,
  pkgUnitCost: 0,
  pkgPackQty: 1,
  pkgMadeItems: 1,
  wastePct: 0,
  markupPct: 200,
  notes: '',
  activeRecipeId: null,
  savedRecipes: [],
  formula: [],
  pantry: [],
  steps: [],
  presets: [
    { id: 'pr1', name: 'Autolyse', mins: 45 },
    { id: 'pr2', name: 'Bulk Ferment', mins: 120 },
    { id: 'pr3', name: 'Proofing', mins: 60 },
    { id: 'pr4', name: 'Bake', mins: 35 }
  ]
};

let state = loadState();
let currentPantryFilter = 'All';
let timerSeconds = 0;
let timerInterval = null;
let activePresetTitle = 'Custom / Manual Time';
let editingPresetIdx = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : structuredClone(defaultState);
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function fmtMoney(val) {
  if (state.currency === 'USD') {
    return '$' + (val / 56).toFixed(2);
  }
  return '₱' + Number(val).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatFromGrams(grams, unit) {
  const factor = UNIT_TO_GRAMS[unit] || 1;
  const val = grams / factor;
  if (unit === 'kg') return val.toFixed(2);
  if (unit === 'tbsp' || unit === 'tsp') return val.toFixed(1);
  return Math.round(val).toLocaleString();
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2200);
}

// Navigation
function switchTab(tabName) {
  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('tab-' + tabName).classList.add('active');
  document.querySelector(`.nav-item[data-tab="${tabName}"]`).classList.add('active');
}

document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Currency Toggle
document.getElementById('currencyToggle').addEventListener('click', () => {
  state.currency = state.currency === 'PHP' ? 'USD' : 'PHP';
  document.getElementById('currencyLabel').textContent = state.currency === 'PHP' ? '₱ PHP' : '$ USD';
  saveState();
  renderAll();
});

// Mode Toggle
document.getElementById('btnModeBakers')?.addEventListener('click', () => setMode('manual'));
document.getElementById('btnModeYield')?.addEventListener('click', () => setMode('manual'));
document.getElementById('btnModeManual')?.addEventListener('click', () => setMode('manual'));

function setMode() {
  state.mode = 'manual';
  saveState();
  renderFormulaAndCosting();
}

// Inputs binding
document.getElementById('activeRecipeTitle').addEventListener('input', (e) => {
  state.recipeTitle = e.target.value;
  saveState();
});

['inputPieceCountOverride', 'inputPieceWeight', 'inputOverhead', 'inputPkgUnitCost', 'inputPkgPackQty', 'inputPkgMadeItems', 'inputWaste', 'markupSlider'].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value) || 0;
    if (id === 'inputFlourWeight') state.flourWeight = val;
    if (id === 'inputBakeLoss' || id === 'inputManualBakeLoss') {
      state.bakeLossPct = val;
      const a = document.getElementById('inputBakeLoss'); if (a) a.value = val;
      const b = document.getElementById('inputManualBakeLoss'); if (b) b.value = val;
    }
    if (id === 'inputPieceCountOverride') state.pieceCountOverride = val > 0 ? Math.floor(val) : null;
    if (id === 'inputPieceWeight' || id === 'inputManualPieceWeight') {
      state.pieceWeight = Math.max(1, val);
      const a = document.getElementById('inputPieceWeight'); if (a) a.value = Math.max(1, val);
      const b = document.getElementById('inputManualPieceWeight'); if (b) b.value = Math.max(1, val);
    }
    if (id === 'inputOverhead') state.overhead = val;
    if (id === 'inputPkgUnitCost') state.pkgUnitCost = val;
    if (id === 'inputPkgPackQty') state.pkgPackQty = Math.max(1, val);
    if (id === 'inputPkgMadeItems') state.pkgMadeItems = Math.max(0, val);
    if (id === 'inputWaste') state.wastePct = val;
    if (id === 'markupSlider') state.markupPct = val;
    saveState();
    renderFormulaAndCosting();
  });
});

document.getElementById('batchNotes').addEventListener('input', (e) => {
  state.notes = e.target.value;
  saveState();
});

// Render Formula & Costing
function getIngredientGrams(item, effectiveFlour, totalPct) {
  if (state.mode === 'manual') {
    const manualGrams = Number(item.manualGrams);
    if (!isNaN(manualGrams) && manualGrams > 0) return manualGrams;
    const rawAmt = Number(item.manualAmt || 0);
    const uFactor = UNIT_TO_GRAMS[item.unit || 'g'] || 1;
    return rawAmt * uFactor;
  }
  return totalPct > 0 ? effectiveFlour * (Number(item.pct || 0) / 100) : 0;
}

function renderFormulaAndCosting() {
  const totalPct = state.formula.reduce((sum, i) => sum + Number(i.pct || 0), 0);
  let effectiveFlour = state.flourWeight;

  if (state.mode === 'yield' && totalPct > 0) {
    const targetDoughWeight = state.yieldCount * state.pieceWeight;
    effectiveFlour = targetDoughWeight / (totalPct / 100);
  }

  state.mode = 'manual';
  const totalDough = state.formula.reduce((sum, i) => sum + getIngredientGrams(i, effectiveFlour, totalPct), 0);
  const yieldPcs = (state.pieceCountOverride && state.pieceCountOverride > 0)
    ? state.pieceCountOverride
    : (state.pieceWeight > 0 && totalDough > 0 ? Math.max(1, Math.floor(totalDough / state.pieceWeight)) : 0);

  const totalLabelEl = document.getElementById('totalPercentLabel');
  if (totalLabelEl) totalLabelEl.textContent = `(${state.formula.length} items)`;
  document.getElementById('statYield').textContent = `${yieldPcs} pcs`;
  document.getElementById('statRawWeight').textContent = `${Math.round(totalDough).toLocaleString()} g`;
  document.getElementById('costingYieldBadge').textContent = `${yieldPcs} pcs`;

  const listEl = document.getElementById('formulaList');
  if (state.formula.length === 0) {
    listEl.innerHTML = `<p class="empty-state">No ingredients added yet. Tap <strong>+ Add</strong> to build your formula.</p>`;
  } else {
    listEl.innerHTML = '';
  }

  let rawCost = 0;
  state.formula.forEach((item, idx) => {
    const grams = getIngredientGrams(item, effectiveFlour, totalPct);
    const linked = item.pantryId ? state.pantry.find(p => p.id === item.pantryId) : null;
    const cpg = linked ? getPantryCostPerGram(linked) : (item.costPerUnit || 0);
    const cost = grams * cpg;
    rawCost += cost;

    const unit = item.unit || 'g';
    const pctOrManualLabel = `${Math.round(grams).toLocaleString()} g`;
    const row = document.createElement('div');
    row.className = 'formula-row';
    row.innerHTML = `
      <span class="name">${item.name}</span>
      <span class="num">${pctOrManualLabel}</span>
      <div class="amt-wrap">
        <span>${formatFromGrams(grams, unit)}</span>
        <select class="unit-select" data-idx="${idx}">
          <option value="g" ${unit === 'g' ? 'selected' : ''}>g</option>
          <option value="kg" ${unit === 'kg' ? 'selected' : ''}>kg</option>
          <option value="tbsp" ${unit === 'tbsp' ? 'selected' : ''}>tbsp</option>
          <option value="tsp" ${unit === 'tsp' ? 'selected' : ''}>tsp</option>
        </select>
      </div>
      <span class="cost">${fmtMoney(cost)} <button class="del-btn" data-del="${idx}" title="Remove">×</button></span>
    `;
    listEl.appendChild(row);
  });

  listEl.querySelectorAll('.unit-select').forEach(sel => {
    sel.addEventListener('change', (e) => {
      const i = parseInt(e.target.dataset.idx, 10);
      state.formula[i].unit = e.target.value;
      saveState();
      renderFormulaAndCosting();
    });
  });

  listEl.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const i = parseInt(e.target.dataset.del, 10);
      state.formula.splice(i, 1);
      saveState();
      renderFormulaAndCosting();
    });
  });

  document.getElementById('formulaRawCost').textContent = fmtMoney(rawCost);

  const pkgUnitCost = Number(state.pkgUnitCost) || 0;
  const pkgPackQty = Math.max(1, Number(state.pkgPackQty) || 1);
  const pkgMadeItems = Math.max(0, Number(state.pkgMadeItems) || 0);
  const costPerPkgItem = pkgUnitCost / pkgPackQty;
  const dynamicPackagingCost = costPerPkgItem * pkgMadeItems;
  state.packaging = dynamicPackagingCost;
  const pkgBadgeEl = document.getElementById('pkgSummaryBadge');
  if (pkgBadgeEl) pkgBadgeEl.textContent = `${fmtMoney(dynamicPackagingCost)} (${pkgMadeItems} pcs)`;
  const pkgNoteEl = document.getElementById('pkgFormulaNote');
  if (pkgNoteEl) pkgNoteEl.textContent = `${fmtMoney(costPerPkgItem)}/pc × ${pkgMadeItems} made items (Pack: ${pkgPackQty} pcs @ ${fmtMoney(pkgUnitCost)})`;

  const baseSubtotal = rawCost + state.overhead + dynamicPackagingCost;
  const wasteCost = baseSubtotal * (state.wastePct / 100);
  const totalBatchCost = baseSubtotal + wasteCost;
  const costPerPiece = yieldPcs > 0 ? totalBatchCost / yieldPcs : 0;
  const sellingPrice = costPerPiece * (state.markupPct / 100);
  const revenue = sellingPrice * yieldPcs;
  const netProfit = revenue - totalBatchCost;
  const marginPct = revenue > 0 ? (netProfit / revenue) * 100 : 0;

  document.getElementById('costRaw').textContent = fmtMoney(rawCost);
  document.getElementById('costTotalBatch').textContent = fmtMoney(totalBatchCost);
  document.getElementById('markupValueBadge').textContent = `${state.markupPct}%`;
  document.getElementById('outCostPerPiece').textContent = fmtMoney(costPerPiece);
  document.getElementById('outSellingPrice').textContent = fmtMoney(sellingPrice);
  document.getElementById('outNetProfit').textContent = fmtMoney(netProfit);
  document.getElementById('outMargin').textContent = `${marginPct.toFixed(1)}%`;
}

// Pantry & Storage
document.getElementById('pantrySearch').addEventListener('input', renderPantry);
document.querySelectorAll('.filter-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    currentPantryFilter = pill.dataset.filter;
    renderPantry();
  });
});

function renderPantry() {
  const q = document.getElementById('pantrySearch').value.toLowerCase();
  const list = document.getElementById('pantryList');

  let alertCount = 0;
  state.pantry.forEach(i => {
    const ratio = i.packWeight > 0 ? i.stock / i.packWeight : 1;
    if (getDaysUntilExpiry(i) <= 14 || ratio < 0.5) alertCount++;
  });
  document.getElementById('shoppingListCount').textContent = `${alertCount} items low or expiring soon`;

  const filtered = state.pantry.filter(item => {
    const matchLoc = currentPantryFilter === 'All' || item.loc === currentPantryFilter;
    const matchQ = item.name.toLowerCase().includes(q) || item.loc.toLowerCase().includes(q);
    return matchLoc && matchQ;
  });

  if (filtered.length === 0) {
    list.innerHTML = `<p class="empty-state glass-card">No pantry items found. Tap <strong>+ Add Item</strong> to add your stock.</p>`;
    return;
  }

  list.innerHTML = '';
  filtered.forEach(item => {
    const unitCost = item.packWeight > 0 ? item.price / item.packWeight : 0;
    const pctLeft = item.packWeight > 0 ? Math.min(100, Math.round((item.stock / item.packWeight) * 100)) : 0;

    const daysLeft = getDaysUntilExpiry(item);
    let badgeClass = 'badge-green';
    let badgeText = `Fresh • ${daysLeft}d`;
    let barClass = '';
    if (daysLeft < 0) {
      badgeClass = 'badge-red';
      badgeText = `Expired`;
      barClass = 'exp';
    } else if (daysLeft <= 3) {
      badgeClass = 'badge-red';
      badgeText = `Expiring • ${daysLeft}d`;
      barClass = 'exp';
    } else if (daysLeft <= 14) {
      badgeClass = 'badge-amber';
      badgeText = `Use Soon • ${daysLeft}d`;
      barClass = 'low';
    }

    const lowTag = pctLeft < 50 ? '<span class="badge badge-amber">Low Stock</span>' : '';

    const card = document.createElement('div');
    card.className = 'glass-card pantry-item';
    card.innerHTML = `
      <div class="pantry-top">
        <div>
          <div class="pantry-title">${item.name}</div>
          <div class="pantry-meta">${item.loc} • ${item.stock.toLocaleString()} / ${item.packWeight.toLocaleString()} ${item.unit}${item.expiryDate ? ` • Exp: ${item.expiryDate}` : ''}</div>
        </div>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <div class="stock-bar-bg">
        <div class="stock-bar-fill ${barClass}" style="width:${pctLeft}%"></div>
      </div>
      <div class="pantry-foot">
        <strong>${fmtMoney(unitCost)} / ${item.unit}</strong>
        <div>${lowTag} <button class="del-btn" data-pdel="${item.id}" title="Delete">Delete</button></div>
      </div>
    `;
    list.appendChild(card);
  });

  list.querySelectorAll('[data-pdel]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      state.pantry = state.pantry.filter(i => i.id !== e.target.dataset.pdel);
      saveState();
      renderPantry();
    });
  });
}

// Bake Checklist & Timer
function renderChecklist() {
  const wrap = document.getElementById('bakeChecklist');
  if (state.steps.length === 0) {
    wrap.innerHTML = `<p class="empty-state">No steps added yet. Tap <strong>+ Add Step</strong> to create your checklist.</p>`;
    document.getElementById('stepsDoneBadge').textContent = `0 / 0 Done`;
    return;
  }

  wrap.innerHTML = '';
  let done = 0;
  state.steps.forEach((step, idx) => {
    if (step.done) done++;
    const row = document.createElement('div');
    row.className = 'check-row' + (step.done ? ' done' : '');
    row.innerHTML = `
      <div class="check-left">
        <div class="check-box">${step.done ? '✓' : ''}</div>
        <span class="check-text">${step.text}</span>
      </div>
      <button class="del-btn" data-sdel="${idx}" title="Remove step">×</button>
    `;
    row.querySelector('.check-left').addEventListener('click', () => {
      state.steps[idx].done = !state.steps[idx].done;
      saveState();
      renderChecklist();
    });
    row.querySelector('[data-sdel]').addEventListener('click', () => {
      state.steps.splice(idx, 1);
      saveState();
      renderChecklist();
    });
    wrap.appendChild(row);
  });
  document.getElementById('stepsDoneBadge').textContent = `${done} / ${state.steps.length} Done`;
}


function renderPresets() {
  if (!Array.isArray(state.presets)) state.presets = [];
  document.getElementById('activePresetLabel').textContent = activePresetTitle;
  const wrap = document.getElementById('timerPresetsList');
  if (!wrap) return;

  if (state.presets.length === 0) {
    wrap.innerHTML = `<p class="empty-state" style="padding:6px 0;">No presets yet. Tap <strong>+ Add Preset</strong> to save task name &amp; minutes.</p>`;
    return;
  }

  wrap.innerHTML = '';
  state.presets.forEach((p, idx) => {
    const chip = document.createElement('div');
    chip.className = 'preset-chip';
    chip.innerHTML = `
      <button type="button" class="preset-chip-btn" data-pidx="${idx}">${p.name} <strong>(${p.mins}m)</strong></button>
      <button type="button" class="preset-edit-btn" data-pedit="${idx}" title="Edit preset">✎</button>
      <button type="button" class="preset-del-btn" data-pdel="${idx}" title="Remove preset">×</button>
    `;
    chip.querySelector('.preset-chip-btn').addEventListener('click', () => {
      clearInterval(timerInterval);
      timerInterval = null;
      const mins = Math.max(1, parseInt(p.mins, 10) || 1);
      timerSeconds = mins * 60;
      activePresetTitle = `${p.name} • ${mins} min`;
      document.getElementById('timerMinsInput').value = mins;
      document.getElementById('activePresetLabel').textContent = activePresetTitle;
      document.getElementById('btnTimerToggle').textContent = 'Start';
      updateTimerDisplay();
      showToast(`Loaded "${p.name}" (${mins}m)`);
    });
    chip.querySelector('.preset-edit-btn').addEventListener('click', () => {
      editingPresetIdx = idx;
      document.getElementById('presetModalTitle').textContent = 'Edit Timer Preset';
      document.getElementById('newPresetName').value = p.name;
      document.getElementById('newPresetMins').value = p.mins;
      document.getElementById('btnSavePresetItem').textContent = 'Update Preset';
      document.getElementById('presetModal').classList.remove('hidden');
    });
    chip.querySelector('.preset-del-btn').addEventListener('click', () => {
      state.presets.splice(idx, 1);
      saveState();
      renderPresets();
    });
    wrap.appendChild(chip);
  });
}

function updateTimerDisplay() {
  const h = String(Math.floor(timerSeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((timerSeconds % 3600) / 60)).padStart(2, '0');
  const s = String(timerSeconds % 60).padStart(2, '0');
  document.getElementById('timerDisplay').textContent = `${h}:${m}:${s}`;
}

document.getElementById('btnSetTimer').addEventListener('click', () => {
  const mins = parseInt(document.getElementById('timerMinsInput').value, 10) || 0;
  clearInterval(timerInterval);
  timerInterval = null;
  timerSeconds = Math.max(0, mins * 60);
  activePresetTitle = mins > 0 ? `Custom Timer • ${mins} min` : 'Custom / Manual Time';
  document.getElementById('activePresetLabel').textContent = activePresetTitle;
  document.getElementById('btnTimerToggle').textContent = 'Start';
  updateTimerDisplay();
});

document.getElementById('btnTimerToggle').addEventListener('click', (e) => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    e.target.textContent = 'Start';
  } else {
    if (timerSeconds <= 0) {
      showToast('Set timer minutes first.');
      return;
    }
    timerInterval = setInterval(() => {
      if (timerSeconds > 0) {
        timerSeconds--;
        updateTimerDisplay();
      } else {
        clearInterval(timerInterval);
        timerInterval = null;
        e.target.textContent = 'Start';
        showToast('Timer complete!');
      }
    }, 1000);
    e.target.textContent = 'Pause';
  }
});

document.getElementById('btnTimerReset').addEventListener('click', () => {
  clearInterval(timerInterval);
  timerInterval = null;
  timerSeconds = 0;
  document.getElementById('btnTimerToggle').textContent = 'Start';
  updateTimerDisplay();
});

// Auto-Deduct Stock
document.getElementById('btnDeductStock').addEventListener('click', () => {
  let deducted = 0;
  state.formula.forEach(f => {
    const match = (f.pantryId && state.pantry.find(p => p.id === f.pantryId)) || state.pantry.find(p => p.name.toLowerCase() === f.name.toLowerCase());
    if (match) {
      const usedGrams = state.flourWeight * (f.pct / 100);
      const factor = UNIT_TO_GRAMS[match.unit] || 1;
      const usedInPantryUnit = usedGrams / factor;
      match.stock = Math.max(0, Number((match.stock - usedInPantryUnit).toFixed(2)));
      deducted++;
    }
  });
  saveState();
  renderPantry();
  showToast(deducted > 0 ? `Deducted ${deducted} pantry item(s).` : 'No matching pantry items found.');
});

// Modals
document.getElementById('btnOpenAddPantry').addEventListener('click', () => document.getElementById('pantryModal').classList.remove('hidden'));
document.getElementById('btnClosePantryModal').addEventListener('click', () => document.getElementById('pantryModal').classList.add('hidden'));
const expInputEl = document.getElementById('newPExp');
if (expInputEl) {
  expInputEl.addEventListener('input', (e) => {
    let digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    if (digits.length >= 3 && digits.length <= 4) {
      e.target.value = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    } else if (digits.length > 4) {
      e.target.value = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else {
      e.target.value = digits;
    }
  });
}

document.getElementById('btnSavePantryItem').addEventListener('click', () => {
  const name = document.getElementById('newPName').value.trim();
  if (!name) return;
  const rawExp = document.getElementById('newPExp').value.trim();
  if (rawExp && !parseExpiryDate(rawExp)) {
    showToast('Use valid MM/DD/YYYY date.');
    return;
  }
  state.pantry.push({
    id: 'p' + Date.now(),
    name,
    loc: document.getElementById('newPLoc').value,
    unit: document.getElementById('newPUnit').value,
    price: parseFloat(document.getElementById('newPPrice').value) || 0,
    packWeight: parseFloat(document.getElementById('newPWeight').value) || 1,
    stock: parseFloat(document.getElementById('newPStock').value) || 0,
    expiryDate: document.getElementById('newPExp').value.trim()
  });
  saveState();
  renderPantry();
  document.getElementById('pantryModal').classList.add('hidden');
  document.getElementById('newPName').value = '';
  document.getElementById('newPExp').value = '';
  showToast('Added to Pantry!');
});

function getPantryCostPerGram(item) {
  if (!item || !item.packWeight) return 0;
  const factor = UNIT_TO_GRAMS[item.unit] || 1;
  const packGrams = item.packWeight * factor;
  return packGrams > 0 ? item.price / packGrams : 0;
}

function populatePantryDropdown() {
  const sel = document.getElementById('newIPantrySelect');
  const saveBtn = document.getElementById('btnSaveIngItem');
  const hint = document.getElementById('pantryIngHint');
  const ingredientsOnly = state.pantry.filter(i => i.loc !== 'Packaging');

  sel.innerHTML = '';
  if (ingredientsOnly.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No ingredients in Pantry yet';
    sel.appendChild(opt);
    saveBtn.disabled = true;
    hint.textContent = 'Add ingredients in the Pantry tab first so they appear here.';
    return;
  }

  saveBtn.disabled = false;
  hint.textContent = 'Cost per gram is automatically pulled from your Pantry.';
  ingredientsOnly.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.id;
    const cpg = getPantryCostPerGram(item);
    opt.textContent = `${item.name} (${item.loc} • ${fmtMoney(cpg)}/g)`;
    sel.appendChild(opt);
  });

  // Sync display unit with selected pantry item
  const first = ingredientsOnly[0];
  if (first && ['g', 'kg', 'tbsp', 'tsp'].includes(first.unit)) {
    document.getElementById('newIUnit').value = first.unit;
  }
}

document.getElementById('newIPantrySelect').addEventListener('change', (e) => {
  const item = state.pantry.find(p => p.id === e.target.value);
  if (item && ['g', 'kg', 'tbsp', 'tsp'].includes(item.unit)) {
    document.getElementById('newIUnit').value = item.unit;
  }
});

document.getElementById('btnOpenAddIng').addEventListener('click', () => {
  populatePantryDropdown();
  document.getElementById('ingModal').classList.remove('hidden');
});
document.getElementById('btnCloseIngModal').addEventListener('click', () => document.getElementById('ingModal').classList.add('hidden'));
document.getElementById('btnSaveIngItem').addEventListener('click', () => {
  const pantryId = document.getElementById('newIPantrySelect').value;
  const pantryItem = state.pantry.find(p => p.id === pantryId);
  if (!pantryItem) {
    showToast('Add an ingredient in Pantry first.');
    return;
  }
  const manualAmt = parseFloat(document.getElementById('newIManualAmt')?.value) || 0;
  if (manualAmt <= 0) {
    showToast('Enter how many grams / amount.');
    return;
  }
  const chosenUnit = document.getElementById('newIManualUnit').value;
  const manualGrams = manualAmt * (UNIT_TO_GRAMS[chosenUnit] || 1);

  state.formula.push({
    id: 'f' + Date.now(),
    pantryId: pantryItem.id,
    name: pantryItem.name,
    pct: 0,
    manualAmt,
    manualGrams,
    unit: chosenUnit,
    costPerUnit: getPantryCostPerGram(pantryItem)
  });
  saveState();
  renderFormulaAndCosting();
  document.getElementById('ingModal').classList.add('hidden');
  if (document.getElementById('newIManualAmt')) document.getElementById('newIManualAmt').value = '';
  showToast('Ingredient added from Pantry!');
});


document.getElementById('btnOpenAddPreset').addEventListener('click', () => {
  editingPresetIdx = null;
  document.getElementById('presetModalTitle').textContent = 'Add Timer Preset';
  document.getElementById('btnSavePresetItem').textContent = 'Save Preset';
  document.getElementById('newPresetName').value = '';
  document.getElementById('newPresetMins').value = '';
  document.getElementById('presetModal').classList.remove('hidden');
});
document.getElementById('btnClosePresetModal').addEventListener('click', () => document.getElementById('presetModal').classList.add('hidden'));
document.getElementById('btnSavePresetItem').addEventListener('click', () => {
  const name = document.getElementById('newPresetName').value.trim();
  const mins = parseInt(document.getElementById('newPresetMins').value, 10);
  if (!name || !mins || mins <= 0) {
    showToast('Enter both task name and minutes.');
    return;
  }
  if (!Array.isArray(state.presets)) state.presets = [];
  if (editingPresetIdx !== null && state.presets[editingPresetIdx]) {
    state.presets[editingPresetIdx].name = name;
    state.presets[editingPresetIdx].mins = mins;
    showToast('Preset updated!');
  } else {
    state.presets.push({ id: 'pr' + Date.now(), name, mins });
    showToast('Preset saved!');
  }
  editingPresetIdx = null;
  saveState();
  renderPresets();
  document.getElementById('presetModal').classList.add('hidden');
  document.getElementById('newPresetName').value = '';
  document.getElementById('newPresetMins').value = '';
});

document.getElementById('btnOpenAddStep').addEventListener('click', () => document.getElementById('stepModal').classList.remove('hidden'));
document.getElementById('btnCloseStepModal').addEventListener('click', () => document.getElementById('stepModal').classList.add('hidden'));
document.getElementById('btnSaveStepItem').addEventListener('click', () => {
  const text = document.getElementById('newStepText').value.trim();
  if (!text) return;
  state.steps.push({ text, done: false });
  saveState();
  renderChecklist();
  document.getElementById('stepModal').classList.add('hidden');
  document.getElementById('newStepText').value = '';
  showToast('Step added!');
});

// More Tab Actions
document.getElementById('btnCopyShopping').addEventListener('click', () => {
  const items = state.pantry
    .filter(i => getDaysUntilExpiry(i) <= 14 || (i.packWeight > 0 && (i.stock / i.packWeight) < 0.5))
    .map(i => `- ${i.name} (${i.loc}, ${i.stock}/${i.packWeight} ${i.unit})`)
    .join('\n');
  navigator.clipboard?.writeText(items || 'All pantry items are well stocked!');
  showToast('Shopping list copied!');
});

document.getElementById('btnExportJson').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'breadcraft-backup.json';
  a.click();
  showToast('Backup downloaded!');
});

document.getElementById('btnResetData').addEventListener('click', () => {
  state = structuredClone(defaultState);
  saveState();
  syncInputs();
  renderAll();
  showToast('All data cleared.');
});


document.getElementById('btnSyncPkgItems')?.addEventListener('click', () => {
  const totalPct = state.formula.reduce((sum, i) => sum + Number(i.pct), 0);
  let effectiveFlour = state.flourWeight;
  if (state.mode === 'yield' && totalPct > 0) {
    effectiveFlour = (state.yieldCount * state.pieceWeight) / (totalPct / 100);
  }
  const totalDough = totalPct > 0 ? effectiveFlour * (totalPct / 100) : 0;
  const yieldPcs = state.mode === 'yield'
    ? state.yieldCount
    : (state.pieceWeight > 0 && totalDough > 0 ? Math.max(1, Math.floor(totalDough / state.pieceWeight)) : 0);

  state.pkgMadeItems = yieldPcs;
  document.getElementById('inputPkgMadeItems').value = yieldPcs;
  saveState();
  renderFormulaAndCosting();
  showToast(`Synced Made Items to ${yieldPcs} pcs`);
});

function syncInputs() {
  const titleEl = document.getElementById('activeRecipeTitle'); if (titleEl) titleEl.value = state.recipeTitle || '';
  const ovEl = document.getElementById('inputPieceCountOverride'); if (ovEl) ovEl.value = state.pieceCountOverride || '';
  const pwEl = document.getElementById('inputPieceWeight'); if (pwEl) pwEl.value = state.pieceWeight ?? 100;
  const ohEl = document.getElementById('inputOverhead'); if (ohEl) ohEl.value = state.overhead ?? 0;
  const puEl = document.getElementById('inputPkgUnitCost'); if (puEl) puEl.value = state.pkgUnitCost ?? 0;
  const pqEl = document.getElementById('inputPkgPackQty'); if (pqEl) pqEl.value = state.pkgPackQty ?? 1;
  const pmEl = document.getElementById('inputPkgMadeItems'); if (pmEl) pmEl.value = state.pkgMadeItems ?? 1;
  const wEl = document.getElementById('inputWaste'); if (wEl) wEl.value = state.wastePct ?? 0;
  const mEl = document.getElementById('markupSlider'); if (mEl) mEl.value = state.markupPct ?? 200;
  const nEl = document.getElementById('batchNotes'); if (nEl) nEl.value = state.notes || '';
  const cEl = document.getElementById('currencyLabel'); if (cEl) cEl.textContent = state.currency === 'PHP' ? '₱ PHP' : '$ USD';
}


function renderSavedRecipes() {
  if (!Array.isArray(state.savedRecipes)) state.savedRecipes = [];
  const countEl = document.getElementById('savedRecipesCount');
  const listEl = document.getElementById('savedRecipesList');
  if (!countEl || !listEl) return;

  countEl.textContent = `(${state.savedRecipes.length})`;
  if (state.savedRecipes.length === 0) {
    listEl.innerHTML = `<p class="empty-state" style="padding:6px 0;">No saved recipes yet. Build a formula and tap <strong>Save</strong> to store it here.</p>`;
    return;
  }

  listEl.innerHTML = '';
  state.savedRecipes.forEach((rec) => {
    const isActive = state.activeRecipeId === rec.id;
    const ingCount = Array.isArray(rec.formula) ? rec.formula.length : 0;
    const totalPct = Array.isArray(rec.formula) ? rec.formula.reduce((s, i) => s + Number(i.pct || 0), 0) : 0;

    const row = document.createElement('div');
    row.className = 'saved-recipe-row' + (isActive ? ' active-recipe' : '');
    row.innerHTML = `
      <div class="saved-recipe-info" data-rload="${rec.id}">
        <span class="saved-recipe-title">${rec.recipeTitle || 'Untitled Recipe'}</span>
        <span class="saved-recipe-meta">${ingCount} ingredient(s) • ${totalPct.toFixed(1).replace(/\.0$/, '')}% • ${rec.mode === 'yield' ? 'Yield Scaling' : "Baker's %"}</span>
      </div>
      <div class="saved-recipe-actions">
        <button type="button" class="pill-btn primary-sm" data-rload="${rec.id}" style="padding:4px 10px;font-size:0.72rem;">${isActive ? 'Loaded' : 'Load'}</button>
        <button type="button" class="del-btn" data-rdel="${rec.id}" title="Delete recipe">×</button>
      </div>
    `;
    row.querySelectorAll('[data-rload]').forEach(el => {
      el.addEventListener('click', () => loadSavedRecipe(rec.id));
    });
    row.querySelector('[data-rdel]').addEventListener('click', () => {
      state.savedRecipes = state.savedRecipes.filter(r => r.id !== rec.id);
      if (state.activeRecipeId === rec.id) state.activeRecipeId = null;
      saveState();
      renderSavedRecipes();
      showToast('Recipe deleted.');
    });
    listEl.appendChild(row);
  });
}

function saveCurrentRecipe() {
  const title = (state.recipeTitle || '').trim();
  if (!title) {
    showToast('Enter a Recipe Name first.');
    document.getElementById('activeRecipeTitle')?.focus();
    return;
  }
  if (!Array.isArray(state.savedRecipes)) state.savedRecipes = [];

  const snapshot = {
    id: state.activeRecipeId || ('rec' + Date.now()),
    recipeTitle: title,
    mode: state.mode,
    flourWeight: state.flourWeight,
    bakeLossPct: state.bakeLossPct,
    yieldCount: state.yieldCount,
    pieceWeight: state.pieceWeight,
    overhead: state.overhead,
    pkgUnitCost: state.pkgUnitCost,
    pkgPackQty: state.pkgPackQty,
    pkgMadeItems: state.pkgMadeItems,
    wastePct: state.wastePct,
    markupPct: state.markupPct,
    notes: state.notes,
    formula: structuredClone(state.formula || []),
    steps: structuredClone(state.steps || []),
    updatedAt: new Date().toISOString()
  };

  const existingIdx = state.savedRecipes.findIndex(r => r.id === snapshot.id);
  if (existingIdx >= 0) {
    state.savedRecipes[existingIdx] = snapshot;
    showToast(`Updated "${title}"!`);
  } else {
    state.savedRecipes.unshift(snapshot);
    showToast(`Saved "${title}"!`);
  }
  state.activeRecipeId = snapshot.id;
  saveState();
  renderSavedRecipes();
}

function loadSavedRecipe(id) {
  const rec = (state.savedRecipes || []).find(r => r.id === id);
  if (!rec) return;
  state.activeRecipeId = rec.id;
  state.recipeTitle = rec.recipeTitle || '';
  state.mode = rec.mode || 'bakers';
  state.flourWeight = rec.flourWeight ?? 1000;
  state.bakeLossPct = rec.bakeLossPct ?? 10;
  state.yieldCount = rec.yieldCount ?? 1;
  state.pieceWeight = rec.pieceWeight ?? 100;
  state.overhead = rec.overhead ?? 0;
  state.pkgUnitCost = rec.pkgUnitCost ?? 0;
  state.pkgPackQty = rec.pkgPackQty ?? 1;
  state.pkgMadeItems = rec.pkgMadeItems ?? 1;
  state.wastePct = rec.wastePct ?? 0;
  state.markupPct = rec.markupPct ?? 200;
  state.notes = rec.notes || '';
  state.formula = structuredClone(rec.formula || []);
  state.steps = structuredClone(rec.steps || []);

  saveState();
  syncInputs();
  setMode(state.mode);
  renderAll();
  showToast(`Loaded "${rec.recipeTitle}"`);
}

function startNewRecipe() {
  state.activeRecipeId = null;
  state.recipeTitle = '';
  state.formula = [];
  state.steps = [];
  state.notes = '';
  state.flourWeight = 1000;
  state.bakeLossPct = 10;
  state.yieldCount = 1;
  state.pieceWeight = 100;
  state.overhead = 0;
  state.pkgUnitCost = 0;
  state.pkgPackQty = 1;
  state.pkgMadeItems = 1;
  state.wastePct = 0;
  state.markupPct = 200;
  saveState();
  syncInputs();
  renderAll();
  document.getElementById('activeRecipeTitle')?.focus();
  showToast('Started a new blank recipe.');
}

document.getElementById('btnSaveCurrentRecipe')?.addEventListener('click', saveCurrentRecipe);
document.getElementById('btnNewRecipe')?.addEventListener('click', startNewRecipe);

function renderAll() {
  renderSavedRecipes();
  renderFormulaAndCosting();
  renderPantry();
  renderChecklist();
  renderPresets();
  updateTimerDisplay();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

syncInputs();
setMode(state.mode);
renderAll();
