'use strict';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const views = ['overview', 'queue', 'intake', 'policy'];
const statuses = [
  'PENDING_HUMAN_REVIEW', 'APPROVED_FOR_SEND', 'EXCHANGE_APPROVED',
  'AWAITING_CUSTOMER_INFO', 'ESCALATED', 'DECLINED_REVIEWED', 'CLOSED',
];
const eligibilities = ['ELIGIBLE', 'EXCHANGE_RECOMMENDED', 'CONDITIONAL_REVIEW', 'INELIGIBLE'];
const reasons = [
  'changed_mind', 'wrong_size', 'color_mismatch', 'damaged_in_transit',
  'defective_item', 'style_preference', 'wrong_item_received', 'other',
];
const conditions = ['unworn_with_tags', 'unopened', 'defective_reported', 'used_missing_tags'];

const scenarios = [
  { key: 'scenarioExchange', order: 'SYN-1002', reason: 'wrong_size', condition: 'unworn_with_tags', exchange: true, icon: 'return', tone: 'green' },
  { key: 'scenarioPriority', order: 'SYN-1006', reason: 'color_mismatch', condition: 'unworn_with_tags', photo: true, lang: 'ar', icon: 'clock', tone: 'gold' },
  { key: 'scenarioDefect', order: 'SYN-1004', reason: 'defective_item', condition: 'defective_reported', icon: 'shield', tone: 'lilac' },
  { key: 'scenarioPhoto', order: 'SYN-1005', reason: 'damaged_in_transit', condition: 'defective_reported', photo: false, icon: 'alert', tone: 'sky' },
];

const iconPaths = {
  brand: '<path d="M9 10H4V5m0 5a8 8 0 1 1 1.8 6.4"/><path d="m9.5 12.5 2 2 4-4"/>',
  return: '<path d="M9 9H4V4m0 5a8 8 0 1 1 0 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  queue: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 14h6"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>',
  shield: '<path d="M12 21s7-3 7-9V6l-7-3-7 3v6c0 6 7 9 7 9z"/><path d="m9 12 2 2 4-4"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12m3 6h-5v4h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  moon: '<path d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11z"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  clipboard: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M9 11h6m-6 4h4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.5 13.5 8.5 15.5 10.5 10.5 15.5 8.5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/>',
  chart: '<path d="M4 19V5m0 14h16"/><rect x="7" y="11" width="3" height="5" rx="0.5"/><rect x="12" y="7" width="3" height="9" rx="0.5"/><rect x="17" y="9" width="3" height="7" rx="0.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/>',
};

const tone = {
  ELIGIBLE: 'green',
  EXCHANGE_RECOMMENDED: 'sky',
  CONDITIONAL_REVIEW: 'gold',
  INELIGIBLE: 'rose',
  PENDING_HUMAN_REVIEW: 'gold',
  APPROVED_FOR_SEND: 'green',
  EXCHANGE_APPROVED: 'sky',
  AWAITING_CUSTOMER_INFO: 'gold',
  ESCALATED: 'lilac',
  DECLINED_REVIEWED: 'rose',
  CLOSED: 'neutral',
  HIGH: 'gold',
  NORMAL: 'neutral',
};

const state = {
  locale: 'en',
  view: 'overview',
  summary: null,
  policy: null,
  hosted: false,
  cases: null,
  orders: [],
  selected: null,
  case: null,
  draftLanguage: 'en',
  simDraftLanguage: 'en',
  eligibilityFilter: '',
  detailRequest: 0,
  simRequest: 0,
  whatIfRequest: 0,
  loadingDetail: false,
  loading: false,
  mutating: false,
  scenario: null,
  simulation: null,
  whatIf: null,
  whatIfPreset: 'active',
  notice: null,
  toast: null,
  mobileDetail: false,
  onboardingDismissed: false,
};

let simTimer = null;
let whatIfTimer = null;

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (iconPaths[name] || '') + '</svg>';
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function t(key, values = {}) {
  const dict = translations[state.locale] || translations.en;
  const message = dict[key] ?? translations.en[key] ?? key;
  return message.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

function tCat(category) {
  return t('cat_' + category) !== 'cat_' + category ? t('cat_' + category) : category;
}

function tChannel(channel) {
  return t('ch_' + channel) !== 'ch_' + channel ? t('ch_' + channel) : channel;
}

function num(value) {
  return new Intl.NumberFormat(state.locale === 'ar' ? 'ar-EG' : 'en', { maximumFractionDigits: 2 }).format(value);
}

function pct(value) {
  return new Intl.NumberFormat(state.locale === 'ar' ? 'ar-EG' : 'en', {
    style: 'percent', maximumFractionDigits: 1,
  }).format(value / 100);
}

function money(value) {
  const curr = state.policy?.currency || 'EGP';
  return num(value) + ' ' + (curr === 'EGP' && state.locale === 'ar' ? 'ج.م.' : curr);
}

function preferences(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // Storage optional
  }
}

function setTheme(theme) {
  root.dataset.theme = theme;
  const light = theme === 'light';
  const symbol = light ? 'moon' : 'sun';
  $('themeIcon').dataset.icon = symbol;
  $('themeIcon').innerHTML = icon(symbol);
  $('themeLabel').textContent = t(light ? 'darkMode' : 'lightMode');
  $('themeHint').textContent = t(light ? 'darkHint' : 'lightHint');
}

function initLocale(locale) {
  state.locale = locale;
  root.lang = locale;
  root.dir = locale === 'ar' ? 'rtl' : 'ltr';
  $('localeToggle').textContent = locale === 'ar' ? 'English' : 'العربية';
  $('localeToggle').lang = locale === 'ar' ? 'en' : 'ar';
  $('localeToggle').setAttribute('aria-label', $('localeToggle').textContent);
  document.querySelectorAll('[data-t]').forEach((node) => {
    node.textContent = t(node.dataset.t);
  });
  document.querySelectorAll('[data-label]').forEach((node) => {
    node.setAttribute('aria-label', t(node.dataset.label));
  });
  document.querySelectorAll('[data-placeholder]').forEach((node) => {
    node.placeholder = t(node.dataset.placeholder);
  });
  $('viewName').textContent = t(state.view);
  $('policyDescription').textContent = t(state.hosted ? 'policyReadOnly' : 'policyIntro');
  setTheme(root.dataset.theme);
  populateOptions();
  renderEligibilityChips();
  renderSimulatorPresets();
  renderDashboard();
  renderQueue();
  showDetailState();
  renderCase();
  renderScenario();
  renderSimulation();
  renderWhatIf();
  renderNotice();
  if (state.toast) $(state.toast.id).textContent = t(state.toast.key);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json', 'X-Demo-Write': '1' },
    ...options,
  });
  if (!response.ok) {
    const error = new Error('Demo request failed');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function renderNotice() {
  $('notice').hidden = !state.notice;
  if (!state.notice) return;
  $('noticeMessage').textContent = t(state.notice.key);
  $('retryBtn').hidden = !state.notice.retry;
}

function showError(error, key, retry) {
  const denied = error.status === 401 || error.status === 403;
  state.notice = { key: denied ? 'accessClosed' : key, retry: denied ? null : retry };
  renderNotice();
}

function setToast(id, key) {
  if (state.toast && $(state.toast.id)) $(state.toast.id).textContent = '';
  state.toast = { id, key };
  $(id).textContent = t(key);
  $('announcement').textContent = t(key);
}

function showView(view, focus = true) {
  state.view = view;
  views.forEach((name) => { $(name).hidden = name !== view; });
  document.querySelectorAll('[data-view]').forEach((button) => {
    if (button.dataset.view === view) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('viewName').textContent = t(view);
  if (focus) {
    const title = $(view).querySelector('h1');
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  }
  if (view === 'queue' && !state.selected && filteredCases().length) {
    const first = filteredCases()[0];
    if (first) void selectCase(first.case_id);
  }
  if (view === 'intake' && state.orders.length && !state.simulation) {
    scheduleSimulation();
  }
  if (view === 'policy' && state.policy && !state.whatIf) {
    scheduleWhatIf();
  }
}

function badge(key) {
  const label = esc(t(key));
  const color = tone[key] || 'neutral';
  return '<span class="badge ' + color + '"><span class="badge-dot" aria-hidden="true"></span>' + label + '</span>';
}

/* ---------------- CHARTS (SVG, Zero Inline Styles, CSP-Safe) ---------------- */

function renderDonutChart(s) {
  const el = $('distributionChart');
  const entries = eligibilities
    .map((key) => [key, s.by_eligibility[key] || 0])
    .filter(([, count]) => count > 0);
  if (!entries.length) {
    el.innerHTML = '<p class="empty-inline">' + esc(t('emptyChart')) + '</p>';
    return;
  }
  const total = entries.reduce((sum, [, c]) => sum + c, 0);
  const r = 58;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const segments = entries.map(([key, count]) => {
    const len = (count / total) * circ;
    const seg = '<circle class="donut-seg ' + (tone[key] || 'sky') + '" cx="80" cy="80" r="' + r +
      '" stroke-dasharray="' + len.toFixed(2) + ' ' + circ.toFixed(2) +
      '" stroke-dashoffset="' + (-offset).toFixed(2) + '" data-jump-elig="' + esc(key) + '" tabindex="0" role="button" aria-label="' +
      esc(t(key) + ': ' + num(count)) + '"><title>' + esc(t(key) + ' — ' + num(count)) + '</title></circle>';
    offset += len;
    return seg;
  }).join('');

  const legend = entries.map(([key, count]) => {
    const share = pct((count / total) * 100);
    return '<li><button type="button" class="legend-btn" data-jump-elig="' + esc(key) + '">' +
      '<span class="legend-left"><span class="legend-swatch ' + (tone[key] || 'sky') + '"></span><span>' + esc(t(key)) + '</span></span>' +
      '<span class="legend-right"><strong>' + esc(num(count)) + '</strong><small>(' + esc(share) + ')</small></span>' +
      '</button></li>';
  }).join('');

  el.innerHTML =
    '<div class="donut-svg-wrap">' +
      '<svg class="donut-svg" viewBox="0 0 160 160" aria-hidden="true">' +
        '<circle class="donut-track" cx="80" cy="80" r="' + r + '"/>' +
        segments +
      '</svg>' +
      '<div class="donut-center"><strong>' + esc(num(total)) + '</strong><small>' + esc(t('totalCases')) + '</small></div>' +
    '</div>' +
    '<ul class="legend-list">' + legend + '</ul>';
}

function renderGroupedFinancialChart(s) {
  const el = $('financialChart');
  const rows = eligibilities
    .map((key) => {
      const f = s.financial_by_eligibility[key] || { exchange_retention: 0, refund_exposure: 0 };
      return { key, ret: f.exchange_retention || 0, ref: f.refund_exposure || 0 };
    })
    .filter((r) => r.ret > 0 || r.ref > 0);

  if (!rows.length) {
    el.innerHTML = '<p class="empty-inline">' + esc(t('emptyChart')) + '</p>';
    return;
  }

  const maxVal = Math.max(...rows.flatMap((r) => [r.ret, r.ref]), 1);
  const svgW = 460;
  const svgH = 178;
  const plotTop = 22;
  const plotBottom = 142;
  const plotH = plotBottom - plotTop;
  const groupW = svgW / rows.length;
  const barW = Math.min(28, Math.max(16, groupW * 0.24));

  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = (plotBottom - ratio * plotH).toFixed(1);
    const val = Math.round(maxVal * ratio);
    return '<line class="chart-grid-line" x1="8" y1="' + y + '" x2="' + (svgW - 8) + '" y2="' + y + '"/>' +
      '<text class="chart-axis-text" x="8" y="' + (Number(y) - 4) + '">' + esc(num(val)) + '</text>';
  }).join('');

  const groups = rows.map((r, idx) => {
    const cx = idx * groupW + groupW / 2;
    const hRet = Math.max(r.ret > 0 ? 4 : 0, (r.ret / maxVal) * plotH);
    const hRef = Math.max(r.ref > 0 ? 4 : 0, (r.ref / maxVal) * plotH);
    const xRet = (cx - barW - 3).toFixed(1);
    const xRef = (cx + 3).toFixed(1);
    const yRet = (plotBottom - hRet).toFixed(1);
    const yRef = (plotBottom - hRef).toFixed(1);
    return '<g>' +
      '<rect class="bar-ret" x="' + xRet + '" y="' + yRet + '" width="' + barW + '" height="' + hRet.toFixed(1) + '"><title>' + esc(t(r.key) + ': ' + money(r.ret)) + '</title></rect>' +
      (r.ret > 0 ? '<text class="chart-val-text" x="' + (Number(xRet) + barW / 2).toFixed(1) + '" y="' + (Number(yRet) - 5).toFixed(1) + '" text-anchor="middle">' + esc(num(r.ret)) + '</text>' : '') +
      '<rect class="bar-ref" x="' + xRef + '" y="' + yRef + '" width="' + barW + '" height="' + hRef.toFixed(1) + '"><title>' + esc(t(r.key) + ': ' + money(r.ref)) + '</title></rect>' +
      (r.ref > 0 ? '<text class="chart-val-text" x="' + (Number(xRef) + barW / 2).toFixed(1) + '" y="' + (Number(yRef) - 5).toFixed(1) + '" text-anchor="middle">' + esc(num(r.ref)) + '</text>' : '') +
      '<text class="chart-axis-text" x="' + cx.toFixed(1) + '" y="164" text-anchor="middle">' + esc(t(r.key)) + '</text>' +
      '</g>';
  }).join('');

  el.innerHTML =
    '<svg class="grouped-svg" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="' + esc(t('financialComparison')) + '">' +
      gridLines + groups +
    '</svg>' +
    '<div class="chart-inline-legend">' +
      '<span><span class="legend-swatch green"></span>' + esc(t('retention')) + '</span>' +
      '<span><span class="legend-swatch rose"></span>' + esc(t('refunds')) + '</span>' +
    '</div>';
}

function renderReasonChart(s) {
  const el = $('reasonChart');
  const entries = Object.entries(s.by_reason || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    el.innerHTML = '<li class="empty-inline">' + esc(t('emptyChart')) + '</li>';
    return;
  }
  const total = entries.reduce((sum, [, c]) => sum + c, 0);
  const max = entries[0][1];
  el.innerHTML = entries.map(([key, count]) => {
    const widthPct = ((count / max) * 100).toFixed(1);
    const share = pct((count / total) * 100);
    return '<li><button type="button" class="lollipop-btn" data-jump-reason="' + esc(key) + '">' +
      '<div class="lollipop-top"><span>' + esc(t(key)) + '</span><strong>' + esc(num(count)) + ' · ' + esc(share) + '</strong></div>' +
      '<svg class="lollipop-svg" viewBox="0 0 300 10" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect class="lollipop-track" x="0" y="1" width="300" height="8" rx="4"/>' +
        '<rect class="lollipop-fill" x="0" y="1" width="' + (Number(widthPct) * 3).toFixed(1) + '" height="8" rx="4"/>' +
      '</svg>' +
    '</button></li>';
  }).join('');
}

function renderPipelineChart(s) {
  const el = $('pipelineChart');
  const statusEntries = Object.entries(s.by_status || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const channelEntries = Object.entries(s.by_channel || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);

  if (!statusEntries.length) {
    el.innerHTML = '<p class="empty-inline">' + esc(t('emptyChart')) + '</p>';
    return;
  }

  const totalStatus = statusEntries.reduce((sum, [, c]) => sum + c, 0);
  let xCursor = 0;
  const barSegments = statusEntries.map(([st, count]) => {
    const w = (count / totalStatus) * 300;
    const segClass = 'seg-' + (tone[st] || 'neutral');
    const rect = '<rect class="' + segClass + '" x="' + xCursor.toFixed(2) + '" y="0" width="' + w.toFixed(2) + '" height="16"><title>' + esc(t(st) + ': ' + num(count)) + '</title></rect>';
    xCursor += w;
    return rect;
  }).join('');

  const statusPills = statusEntries.map(([st, count]) =>
    '<span class="mini-stat-pill"><span class="legend-swatch ' + (tone[st] || 'neutral') + '"></span>' +
    esc(t(st)) + ' <strong>' + esc(num(count)) + '</strong></span>'
  ).join('');

  const maxChannel = channelEntries.length ? channelEntries[0][1] : 1;
  const channelHtml = channelEntries.map(([ch, count]) => {
    const w = ((count / maxChannel) * 180).toFixed(1);
    return '<div class="channel-row">' +
      '<span>' + esc(tChannel(ch)) + '</span>' +
      '<svg class="channel-bar-svg" viewBox="0 0 180 8" preserveAspectRatio="none" aria-hidden="true">' +
        '<rect class="lollipop-track" x="0" y="0" width="180" height="8" rx="4"/>' +
        '<rect class="channel-bar-fill" x="0" y="0" width="' + w + '" height="8" rx="4"/>' +
      '</svg>' +
      '<strong>' + esc(num(count)) + '</strong>' +
    '</div>';
  }).join('');

  el.innerHTML =
    '<div>' +
      '<div class="sub-block-title">' + esc(t('pipelineStageTitle')) + '</div>' +
      '<svg class="stacked-svg" viewBox="0 0 300 16" preserveAspectRatio="none" role="img" aria-label="' + esc(t('pipelineStageTitle')) + '">' +
        barSegments +
      '</svg>' +
      '<div class="mini-pill-grid">' + statusPills + '</div>' +
    '</div>' +
    '<div>' +
      '<div class="sub-block-title">' + esc(t('channelMixTitle')) + '</div>' +
      '<div class="channel-rows">' + channelHtml + '</div>' +
    '</div>';
}

function renderDashboard() {
  $('overviewData').setAttribute('aria-busy', String(state.loading));
  const s = state.summary;
  const p = state.policy;

  if (p) {
    $('merchantPill').hidden = false;
    $('merchantPill').textContent = p.merchant_name;
    $('benefit1Desc').textContent = t('benefit1Desc', { bonus: num(p.exchange_bonus_percent) });
    $('activePolicyPills').innerHTML =
      '<span class="policy-chip">' + esc(t('activePolicyBar')) + ': <strong>' + esc(num(p.return_window_days)) + ' ' + esc(t('daysUnit')) + '</strong></span>' +
      '<span class="policy-chip">+' + esc(num(p.exchange_bonus_percent)) + '% ' + esc(t('bonusUnit')) + '</span>' +
      '<span class="policy-chip">' + esc(t('thresholdUnit')) + ': <strong>' + esc(money(p.high_value_threshold)) + '</strong></span>';
  }

  if (!s) {
    ['distributionChart', 'financialChart', 'reasonChart', 'pipelineChart'].forEach((id) => {
      $(id).innerHTML = '<p class="empty-inline">' + esc(t(state.loading ? 'loadingCases' : 'emptyChart')) + '</p>';
    });
    return;
  }

  $('kpiTotal').textContent = num(s.total_cases);
  $('kpiTotalSub').textContent = t('allCases', {
    reviewed: num(s.reviewed_cases ?? (s.total_cases - s.pending_human_review)),
    pending: num(s.pending_human_review),
  });
  $('kpiPending').textContent = num(s.pending_human_review);
  $('kpiPendingSub').textContent = t('awaitingDecision', { high: num(s.high_priority_cases ?? 0) });
  $('kpiValidated').textContent = pct(s.auto_validated_rate);
  $('kpiRetention').textContent = money(s.exchange_retention_potential);
  $('kpiRetentionSub').textContent = s.exchange_credit_total != null
    ? t('exchangeBonusNote', { credit: money(s.exchange_credit_total) })
    : t('syntheticEstimate');
  $('kpiExposure').textContent = money(s.refund_exposure_total);

  const badgeEl = $('navPendingBadge');
  badgeEl.hidden = !s.pending_human_review;
  badgeEl.textContent = num(s.pending_human_review);

  renderDonutChart(s);
  renderGroupedFinancialChart(s);
  renderReasonChart(s);
  renderPipelineChart(s);
}

/* ---------------- OPTIONS & WORKBENCH ---------------- */

function fillSelect(id, pairs, retainEmpty = false) {
  const el = $(id);
  const previous = el.value;
  const empty = retainEmpty ? el.options[0] : null;
  el.replaceChildren(...(empty ? [empty] : []), ...pairs.map(([value, label]) => new Option(label, value)));
  if (Array.from(el.options).some((option) => option.value === previous)) el.value = previous;
}

function populateOptions() {
  const localized = (values) => values.map((value) => [value, t(value)]);
  fillSelect('statusFilter', localized(statuses), true);
  fillSelect('priorityFilter', localized(['HIGH', 'NORMAL']), true);
  fillSelect('intakeReason', localized(reasons));
  fillSelect('intakeCondition', localized(conditions));
  fillSelect('intakeOrderSelect', state.orders.map((o) => [
    o.order_number, [o.order_number, o.item_name, money(o.order_amount)].join(' · '),
  ]));
  renderOrderSnapshot();
}

function renderEligibilityChips() {
  const chips = [['', t('allEligibility')], ...eligibilities.map((e) => [e, t(e)])];
  $('eligibilityChips').innerHTML = chips.map(([val, label]) =>
    '<button type="button" class="chip-btn" data-elig-chip="' + esc(val) + '" aria-pressed="' +
    String(state.eligibilityFilter === val) + '">' + esc(label) + '</button>'
  ).join('');
}

function hasActiveFilters() {
  return Boolean(
    state.eligibilityFilter ||
    $('statusFilter').value ||
    $('priorityFilter').value ||
    $('searchInput').value.trim()
  );
}

function filteredCases() {
  const status = $('statusFilter').value;
  const priority = $('priorityFilter').value;
  const sort = $('sortFilter').value;
  const search = $('searchInput').value.trim().toLowerCase();

  const items = (state.cases || []).filter((c) =>
    (!status || c.status === status) &&
    (!state.eligibilityFilter || c.eligibility === state.eligibilityFilter) &&
    (!priority || c.priority === priority) &&
    (!search || [c.case_id, c.order_number, c.customer_name, c.item_name, c.reason, t(c.reason)]
      .some((v) => String(v || '').toLowerCase().includes(search)))
  );

  if (sort === 'amount_desc') {
    items.sort((a, b) => Number(b.order_amount) - Number(a.order_amount));
  } else if (sort === 'priority') {
    items.sort((a, b) => (a.priority === 'HIGH' ? -1 : 1) - (b.priority === 'HIGH' ? -1 : 1) || Number(b.order_amount) - Number(a.order_amount));
  }
  return items;
}

function renderQueue() {
  const cases = filteredCases();
  const hasCases = cases.length > 0;
  const filtersActive = hasActiveFilters();

  $('clearFiltersBtn').hidden = !filtersActive;
  $('emptyResetFiltersBtn').hidden = !filtersActive || hasCases;
  $('queueState').hidden = hasCases;
  $('queueStateText').textContent = t(
    state.loading && !state.cases ? 'loadingCases' : !state.cases && state.notice ? 'loadFailed' : 'emptyQueue'
  );
  $('caseList').hidden = !hasCases;
  $('caseCount').textContent = state.cases ? num(cases.length) : '';

  $('caseList').innerHTML = cases.map((c) => {
    const selected = c.case_id === state.selected;
    const ageLabel = c.days_since_delivery != null ? t('daysAgo', { days: num(c.days_since_delivery) }) : '';
    return '<li><button type="button" class="case-item-btn" data-case-id="' + esc(c.case_id) +
      '" role="option" aria-selected="' + String(selected) + '">' +
      '<div class="case-row-top">' +
        '<span class="case-id-group"><span class="mono-id" dir="ltr">' + esc(c.case_id) + '</span>' +
        '<span class="mono-meta" dir="ltr">' + esc(c.order_number) + '</span>' +
        '<span class="badge neutral">' + esc(tChannel(c.channel)) + '</span></span>' +
        '<span class="case-amount">' + esc(money(c.order_amount)) + '</span>' +
      '</div>' +
      '<div class="case-row-mid">' +
        '<strong dir="auto">' + esc(c.customer_name) + '</strong>' +
        '<small dir="auto">' + esc(c.item_name) + ' · ' + esc(tCat(c.item_category)) + '</small>' +
      '</div>' +
      '<div class="case-row-bot">' +
        '<span class="case-bot-badges">' + badge(c.eligibility) + badge(c.status) + (c.priority === 'HIGH' ? badge('HIGH') : '') + '</span>' +
        '<span class="age-text">' + esc(ageLabel) + '</span>' +
      '</div>' +
    '</button></li>';
  }).join('');
}

function selectTag(caseId) {
  document.querySelectorAll('#caseList [data-case-id]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.caseId === caseId));
  });
}

function showDetailState() {
  const showDetail = Boolean(state.case) && !state.loadingDetail;
  $('detailEmpty').hidden = showDetail;
  $('detailEmptyText').textContent = t(state.loadingDetail ? 'loadingCase' : 'chooseCase');
  $('detailContent').hidden = !showDetail;
  $('detailPanel').setAttribute('aria-busy', String(state.loadingDetail));
  $('workbenchLayout').dataset.mobileDetail = String(state.mobileDetail && Boolean(state.selected));
}

async function selectCase(caseId, moveFocus = false) {
  if (state.mutating) return;
  if (state.case?.case_id === caseId && !state.loadingDetail) {
    if (moveFocus) {
      state.mobileDetail = true;
      showDetailState();
      $('detailCaseTitle').focus();
    }
    return;
  }
  const request = ++state.detailRequest;
  state.selected = caseId;
  state.case = null;
  if (moveFocus) state.mobileDetail = true;
  if (state.toast?.id === 'reviewToast') state.toast = null;
  state.loadingDetail = true;
  selectTag(caseId);
  showDetailState();
  try {
    const { case: selected } = await api('/api/cases/' + encodeURIComponent(caseId));
    if (request !== state.detailRequest) return;
    state.case = selected;
    state.draftLanguage = selected.preferred_language;
    $('reviewerNoteInput').value = '';
    $('reviewToast').textContent = '';
    updateDraftEditor();
  } catch (error) {
    if (request === state.detailRequest) {
      state.selected = null;
      state.mobileDetail = false;
      selectTag(null);
      showError(error, 'loadFailed', () => selectCase(caseId, moveFocus));
    }
  } finally {
    if (request === state.detailRequest) {
      state.loadingDetail = false;
      showDetailState();
      renderCase();
      if (moveFocus && state.case) $('detailCaseTitle').focus();
    }
  }
}

function ruleDetail(rule, c) {
  switch (rule.rule) {
    case 'Return Window': {
      const match = rule.detail.match(/(\d+) days since delivery \(limit: (\d+) days\)/);
      return match ? t('windowDetail', { elapsed: num(Number(match[1])), limit: num(Number(match[2])) }) : rule.detail;
    }
    case 'Category Eligibility': return t(rule.passed ? 'categoryPass' : 'categoryFail');
    case 'Item Condition': return t(rule.passed ? 'conditionPass' : 'conditionFail');
    case 'Evidence / Photo Requirement':
      return t(!rule.passed ? 'photoMissing' : c.has_photo_evidence && /provided/.test(rule.detail) ? 'photoPresent' : 'photoNotNeeded');
    case 'Value Threshold': return t(rule.passed ? 'valuePass' : 'valueFail');
    case 'Merchant Policy Exception': return t('recommendREVIEW_MERCHANT_POLICY');
    default: return rule.detail;
  }
}

function eventDetail(event) {
  const created = event.detail.match(/^Evaluated as ([A-Z_]+) \(([A-Z_]+)\)$/);
  if (created) return t('createdEvent', { eligibility: t(created[1]), action: t(created[2]) });
  const reviewed = event.detail.match(/^Decision: [A-Z_]+ -> ([A-Z_]+)\.\s*(.*)$/);
  if (reviewed) return [t('reviewEvent', { status: t(reviewed[1]) }), reviewed[2]].filter(Boolean).join(' · ');
  if (event.event_type === 'POLICY_REVIEW_REQUIRED') return t('recommendREVIEW_MERCHANT_POLICY');
  return event.detail;
}

function renderComparisonBar(fin) {
  const maxVal = Math.max(fin.exchange_credit || 0, fin.refund_exposure || 0, 1);
  const retW = Math.max(8, Math.round(((fin.exchange_credit || 0) / maxVal) * 200));
  const refW = Math.max(8, Math.round(((fin.refund_exposure || 0) / maxVal) * 200));
  return '<div class="comp-bar-wrap">' +
    '<div class="comp-bar-labels"><span>' + esc(t('refunds')) + ': <strong>' + esc(money(fin.refund_exposure)) + '</strong></span>' +
    '<span>' + esc(t('exchangeCredit', { pct: num(state.policy?.exchange_bonus_percent ?? 10) })) + ': <strong>' + esc(money(fin.exchange_credit)) + '</strong></span></div>' +
    '<svg class="comp-svg" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden="true">' +
      '<rect class="lollipop-track" x="0" y="0" width="200" height="4" rx="2"/>' +
      '<rect class="bar-ref" x="0" y="0" width="' + refW + '" height="4" rx="2"/>' +
      '<rect class="lollipop-track" x="0" y="6" width="200" height="4" rx="2"/>' +
      '<rect class="bar-ret" x="0" y="6" width="' + retW + '" height="4" rx="2"/>' +
    '</svg>' +
  '</div>';
}

function renderCase() {
  const c = state.case;
  if (!c) return;
  enableActions();
  $('detailOrderMeta').textContent = [c.case_id, c.order_number, tChannel(c.channel)].join(' · ');
  $('detailAgeBadge').textContent = c.days_since_delivery != null ? t('daysAgo', { days: num(c.days_since_delivery) }) : '';
  $('detailAgeBadge').hidden = c.days_since_delivery == null;
  $('detailCaseTitle').textContent = c.customer_name;
  $('detailItem').textContent = c.item_name + ' · ' + tCat(c.item_category);
  $('detailBadges').innerHTML = badge(c.eligibility) + badge(c.status) + badge(c.priority);

  const isDone = c.status !== 'PENDING_HUMAN_REVIEW';
  const isEscalated = c.status === 'ESCALATED';
  const step4Class = isEscalated ? 'escalated' : isDone ? 'done' : 'active';
  $('journeyStepper').innerHTML = [
    ['journeyDelivered', 'done'],
    ['journeyIntake', 'done'],
    ['journeyPolicy', 'done'],
    ['journeyDecision', step4Class],
  ].map(([labelKey, cls]) =>
    '<li class="journey-step ' + cls + '"><span class="journey-dot" aria-hidden="true"></span><span>' + esc(t(labelKey)) + '</span></li>'
  ).join('');

  $('recommendationTitle').textContent = t(c.recommended_action);
  const key = 'recommend' + c.recommended_action;
  $('detailRecommendation').textContent = translations.en[key] ? t(key) : c.summary_reason;
  $('detailReason').textContent = t(c.reason) + ' · ' + t(c.item_condition);
  $('detailCustomerNote').textContent = c.customer_note || t('noNote');

  const fin = c.financial_impact;
  $('detailFinanceVisual').innerHTML = renderComparisonBar(fin);
  const bonusPct = num(state.policy?.exchange_bonus_percent ?? 10);
  const figures = [
    [t('orderAmount'), fin.order_amount],
    [t('refunds'), fin.refund_exposure],
    [t('exchangeCredit', { pct: bonusPct }), fin.exchange_credit],
    [t('restockingFee'), fin.restocking_fee],
  ];
  $('detailFinanceGrid').innerHTML = figures.map(([label, value]) =>
    '<div><span>' + esc(label) + '</span><strong>' + esc(money(value)) + '</strong></div>'
  ).join('');

  $('detailRuleList').innerHTML = c.rule_checks.map((r) =>
    '<li><span class="rule-mark ' + (r.passed ? 'green' : 'gold') + '" aria-label="' +
    esc(t(r.passed ? 'pass' : 'flag')) + '">' + (r.passed ? '✓' : '!') + '</span><span><strong>' +
    esc(t(r.rule)) + '</strong><small>' + esc(ruleDetail(r, c)) + '</small></span></li>'
  ).join('');

  const events = c.events || [];
  const dateFmt = new Intl.DateTimeFormat(state.locale === 'ar' ? 'ar-EG' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  $('detailAuditList').innerHTML = events.length ? [...events].reverse().map((e) =>
    '<li><span class="event-dot" aria-hidden="true"></span><div><strong>' + esc(t(e.event_type)) +
    '</strong><p dir="auto">' + esc(eventDetail(e)) + '</p><small>' + esc(t(e.actor)) + ' · <time datetime="' +
    esc(e.created_at) + '">' + esc(dateFmt.format(new Date(e.created_at))) + '</time></small></div></li>'
  ).join('') : '<li>' + esc(t('noActivity')) + '</li>';
}

function updateDraftEditor() {
  if (!state.case) return;
  const c = state.case;
  const lang = state.draftLanguage;
  const editor = $('responseDraftEditor');
  editor.lang = lang;
  editor.dir = lang === 'ar' ? 'rtl' : 'ltr';
  editor.value = (lang === c.preferred_language && c.approved_response) || c['draft_' + lang];
  $('draftCharCount').textContent = t('charCount', { count: num(editor.value.length) });
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang));
  });
}

/* ---------------- SIMULATOR & INTAKE ---------------- */

function renderSimulatorPresets() {
  const html = scenarios.map((s, idx) => {
    const active = state.scenario === scenarios[idx];
    const disabled = state.orders.length && !state.orders.some((o) => o.order_number === s.order);
    return '<button type="button" class="preset-card" data-sim-preset="' + idx + '" aria-pressed="' + String(active) + '"' +
      (disabled ? ' disabled' : '') + '>' +
      '<span class="step-icon ' + s.tone + '">' + icon(s.icon) + '</span>' +
      '<span><strong>' + esc(t(s.key)) + '</strong><small>' + esc(t(s.key + 'Description')) + '</small></span>' +
    '</button>';
  }).join('');
  $('simulatorPresets').innerHTML = html;
}

function renderOrderSnapshot() {
  const orderNum = $('intakeOrderSelect').value;
  const o = state.orders.find((item) => item.order_number === orderNum);
  const el = $('orderSnapshot');
  if (!o) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const deliveredDays = o.days_since_delivery ??
    Math.max(0, Math.round((Date.now() - new Date(o.delivered_at).getTime()) / 86400000));
  el.innerHTML =
    '<div><strong dir="auto">' + esc(o.customer_name) + '</strong><small dir="auto">' +
    esc(o.item_name) + ' · ' + esc(tCat(o.item_category)) + ' · ' + esc(tChannel(o.channel)) + '</small></div>' +
    '<div><strong>' + esc(money(o.order_amount)) + '</strong><small>' + esc(t('daysAgo', { days: num(deliveredDays) })) + '</small></div>';
}

function buildIntakePayload() {
  return {
    order_number: $('intakeOrderSelect').value,
    reason: $('intakeReason').value,
    item_condition: $('intakeCondition').value,
    preferred_language: $('intakeLanguage').value,
    has_photo_evidence: $('intakePhoto').checked,
    prefers_exchange: $('intakeExchange').checked,
    customer_note: state.hosted ? '' : $('intakeNote').value,
  };
}

function scheduleSimulation() {
  if (!state.orders.length || !$('intakeOrderSelect').value) return;
  clearTimeout(simTimer);
  $('simBusyDot').hidden = false;
  simTimer = setTimeout(() => { void runSimulation(); }, 110);
}

async function runSimulation() {
  if (!state.orders.length || !$('intakeOrderSelect').value) return;
  const reqId = ++state.simRequest;
  $('simBusyDot').hidden = false;
  try {
    const { simulation } = await api('/api/simulate', {
      method: 'POST',
      body: JSON.stringify(buildIntakePayload()),
    });
    if (reqId !== state.simRequest) return;
    state.simulation = simulation;
    state.simDraftLanguage = simulation.preferred_language || $('intakeLanguage').value;
    renderSimulation();
  } catch {
    if (reqId === state.simRequest) {
      $('simPreviewBody').innerHTML = '<p class="empty-inline">' + esc(t('loadFailed')) + '</p>';
    }
  } finally {
    if (reqId === state.simRequest) $('simBusyDot').hidden = true;
  }
}

function renderSimulation() {
  const sim = state.simulation;
  const el = $('simPreviewBody');
  if (!sim) {
    el.innerHTML = '<p class="empty-inline">' + esc(t('simulating')) + '</p>';
    return;
  }
  const fin = sim.financial_impact;
  const bonusPct = num(state.policy?.exchange_bonus_percent ?? 10);
  const lang = state.simDraftLanguage;
  const draftText = lang === 'ar' ? sim.draft_ar : sim.draft_en;

  el.innerHTML =
    '<div class="sim-verdict-box">' +
      '<div class="badge-row">' + badge(sim.eligibility) + badge(sim.priority) +
        '<span class="age-pill">' + esc(t('daysAgo', { days: num(sim.days_since_delivery) })) + '</span></div>' +
      '<strong>' + esc(t(sim.recommended_action)) + '</strong>' +
      '<small class="field-note">' + esc(t('recommend' + sim.recommended_action)) + '</small>' +
    '</div>' +
    '<div>' +
      '<h4 class="sub-block-title">' + esc(t('refundVsExchange')) + '</h4>' +
      renderComparisonBar(fin) +
      '<div class="finance-grid">' +
        '<div><span>' + esc(t('orderAmount')) + '</span><strong>' + esc(money(fin.order_amount)) + '</strong></div>' +
        '<div><span>' + esc(t('refunds')) + '</span><strong>' + esc(money(fin.refund_exposure)) + '</strong></div>' +
        '<div><span>' + esc(t('exchangeCredit', { pct: bonusPct })) + '</span><strong>' + esc(money(fin.exchange_credit)) + '</strong></div>' +
        '<div><span>' + esc(t('netRetained')) + '</span><strong>' + esc(money(fin.net_retained_if_exchanged)) + '</strong></div>' +
      '</div>' +
    '</div>' +
    '<div>' +
      '<h4 class="sub-block-title">' + esc(t('checks')) + '</h4>' +
      '<ul class="rules-grid">' + sim.rule_checks.map((r) =>
        '<li><span class="rule-mark ' + (r.passed ? 'green' : 'gold') + '">' + (r.passed ? '✓' : '!') +
        '</span><span><strong>' + esc(t(r.rule)) + '</strong><small>' + esc(ruleDetail(r, buildIntakePayload())) + '</small></span></li>'
      ).join('') + '</ul>' +
    '</div>' +
    '<div>' +
      '<div class="draft-header">' +
        '<h4 class="sub-block-title">' + esc(t('draft')) + '</h4>' +
        '<div class="segmented" data-label="draftLanguage">' +
          '<button type="button" data-sim-lang="en" lang="en" aria-pressed="' + String(lang === 'en') + '">English</button>' +
          '<button type="button" data-sim-lang="ar" lang="ar" aria-pressed="' + String(lang === 'ar') + '">العربية</button>' +
        '</div>' +
      '</div>' +
      '<div class="sim-draft-box" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '" lang="' + lang + '">' + esc(draftText) + '</div>' +
    '</div>';
}

/* ---------------- POLICY STUDIO & WHAT-IF EXPLORER ---------------- */

function populatePolicy() {
  const p = state.policy;
  if (!p) return;
  $('polMerchantName').value = p.merchant_name;
  $('polCurrency').value = p.currency;
  $('polWindowDays').value = p.return_window_days;
  $('polExchangeBonus').value = p.exchange_bonus_percent;
  $('polRestockingFee').value = p.restocking_fee_percent;
  $('polHighValue').value = p.high_value_threshold;
  $('polFinalSale').value = p.final_sale_categories.join(', ');
  $('polPhotoReasons').value = p.require_photo_reasons.join(', ');
}

function readPolicyFormPayload() {
  const splitCsv = (id) => $(id).value.split(',').map((entry) => entry.trim()).filter(Boolean);
  return {
    ...state.policy,
    merchant_name: $('polMerchantName').value.trim() || state.policy.merchant_name,
    currency: $('polCurrency').value.trim() || state.policy.currency,
    return_window_days: Math.max(1, Math.min(365, Number($('polWindowDays').value) || 14)),
    exchange_bonus_percent: Math.max(0, Math.min(50, Number($('polExchangeBonus').value) || 0)),
    restocking_fee_percent: Math.max(0, Math.min(50, Number($('polRestockingFee').value) || 0)),
    high_value_threshold: Math.max(0, Number($('polHighValue').value) || 0),
    final_sale_categories: splitCsv('polFinalSale'),
    require_photo_reasons: splitCsv('polPhotoReasons'),
  };
}

function applyPolicyPreset(preset) {
  if (!state.policy) return;
  state.whatIfPreset = preset;
  document.querySelectorAll('[data-pol-preset]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.polPreset === preset));
  });

  const base = { ...state.policy };
  let candidate = base;
  if (preset === 'retention') {
    candidate = { ...base, return_window_days: 21, exchange_bonus_percent: 15, restocking_fee_percent: 0 };
  } else if (preset === 'strict') {
    candidate = { ...base, return_window_days: 7, exchange_bonus_percent: 10, restocking_fee_percent: 10 };
  }

  if (!state.hosted) {
    $('polWindowDays').value = candidate.return_window_days;
    $('polExchangeBonus').value = candidate.exchange_bonus_percent;
    $('polRestockingFee').value = candidate.restocking_fee_percent;
  }
  scheduleWhatIf(candidate);
}

function scheduleWhatIf(explicitPayload = null) {
  if (!state.policy) return;
  clearTimeout(whatIfTimer);
  const payload = explicitPayload || readPolicyFormPayload();
  whatIfTimer = setTimeout(() => { void runWhatIf(payload); }, 140);
}

async function runWhatIf(payload) {
  const reqId = ++state.whatIfRequest;
  try {
    const { simulation } = await api('/api/simulate-policy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (reqId !== state.whatIfRequest) return;
    state.whatIf = simulation;
    renderWhatIf();
  } catch {
    if (reqId === state.whatIfRequest) {
      $('whatIfBody').innerHTML = '<p class="empty-inline">' + esc(t('whatIfHint')) + '</p>';
    }
  }
}

function formatDelta(value, unitFormatter, positiveIsGood = true) {
  if (Math.abs(value) < 0.01) return '<span class="delta-pill flat">0</span>';
  const sign = value > 0 ? '+' : '';
  const cls = (value > 0) === positiveIsGood ? 'up' : 'down';
  return '<span class="delta-pill ' + cls + '">' + esc(sign + unitFormatter(value)) + '</span>';
}

function renderWhatIf() {
  const w = state.whatIf;
  const el = $('whatIfBody');
  if (!w) {
    el.innerHTML = '<p class="empty-inline">' + esc(t('whatIfHint')) + '</p>';
    return;
  }
  const b = w.baseline;
  const s = w.simulated;
  const d = w.deltas;

  const shiftsHtml = w.case_shifts.length
    ? '<ul class="shift-list">' + w.case_shifts.map((c) =>
        '<li class="shift-row">' +
          '<span><strong class="mono-id" dir="ltr">' + esc(c.case_id) + '</strong> · ' + esc(c.customer_name) + '</span>' +
          '<span>' + badge(c.before_eligibility) + ' → ' + badge(c.after_eligibility) + '</span>' +
        '</li>'
      ).join('') + '</ul>'
    : '<p class="empty-inline">' + esc(t('noCaseShifts')) + '</p>';

  el.innerHTML =
    '<div class="policy-chip">' + esc(t('casesChanged', { count: num(d.changed_cases_count) })) + '</div>' +
    '<div class="whatif-compare-grid">' +
      '<div class="whatif-metric">' +
        '<small>' + esc(t('policyFit')) + '</small>' +
        '<strong>' + esc(pct(b.auto_validated_rate)) + ' → ' + esc(pct(s.auto_validated_rate)) + '</strong>' +
        formatDelta(d.auto_validated_delta, (v) => num(v) + '%', true) +
      '</div>' +
      '<div class="whatif-metric">' +
        '<small>' + esc(t('retention')) + '</small>' +
        '<strong>' + esc(money(s.exchange_retention_potential)) + '</strong>' +
        formatDelta(d.retention_delta, money, true) +
      '</div>' +
      '<div class="whatif-metric">' +
        '<small>' + esc(t('refunds')) + '</small>' +
        '<strong>' + esc(money(s.refund_exposure_total)) + '</strong>' +
        formatDelta(d.refund_delta, money, false) +
      '</div>' +
      '<div class="whatif-metric">' +
        '<small>' + esc(t('exchangeCredit', { pct: num(w.policy.exchange_bonus_percent) })) + '</small>' +
        '<strong>' + esc(money(s.exchange_credit_total)) + '</strong>' +
        formatDelta(d.exchange_credit_delta, money, true) +
      '</div>' +
    '</div>' +
    shiftsHtml;
}

/* ---------------- SHARED WORKSPACE FLOW ---------------- */

function reflectMode() {
  ['savePolicyBtn', 'resetDemoBtn', 'intakeNoteLabel', 'reviewerNoteInput'].forEach((id) => {
    $(id).hidden = state.hosted;
  });
  $('hostedIntakeHint').hidden = !state.hosted;
  document.querySelectorAll('#policyForm input').forEach((el) => { el.readOnly = state.hosted; });
  $('responseDraftEditor').readOnly = state.hosted;
  $('policyDescription').textContent = t(state.hosted ? 'policyReadOnly' : 'policyIntro');
  $('workspaceModeLabel').textContent = t(state.hosted ? 'hostedModeLabel' : 'sandbox');
}

function enableActions() {
  $('createCaseBtn').disabled = state.loading || state.mutating || !state.orders.length;
  $('savePolicyBtn').disabled = state.loading || state.mutating || !state.policy || state.hosted;
  $('resetDemoBtn').disabled = $('savePolicyBtn').disabled;
  const locked = !state.case || state.case.status === 'CLOSED';
  document.querySelectorAll('[data-decision]').forEach((btn) => { btn.disabled = locked || state.mutating; });
  $('reviewerNoteInput').readOnly = locked || state.hosted;
  $('responseDraftEditor').readOnly = locked || state.hosted;
}

async function loadWorkspace() {
  if (state.loading) return;
  state.loading = true;
  enableActions();
  renderDashboard();
  renderQueue();
  try {
    const [dashboard, cases, orders] = await Promise.all([
      api('/api/dashboard'), api('/api/cases'), api('/api/orders'),
    ]);
    state.summary = dashboard.summary;
    state.policy = dashboard.policy;
    state.hosted = dashboard.hosted === true;
    state.cases = cases.cases;
    state.orders = orders.orders;
    state.notice = null;
    populateOptions();
    populatePolicy();
    reflectMode();
    renderSimulatorPresets();
    if (state.view === 'intake' || !$('intakeOrderSelect').value) scheduleSimulation();
    if (state.policy) applyPolicyPreset(state.whatIfPreset);
  } catch (error) {
    showError(error, 'loadFailed', loadWorkspace);
  } finally {
    state.loading = false;
    enableActions();
    renderDashboard();
    renderQueue();
    renderNotice();
  }
  if (state.view === 'queue' && !state.selected && filteredCases().length) {
    await selectCase(filteredCases()[0].case_id);
  }
}

async function mutate(action) {
  if (state.mutating) return false;
  state.mutating = true;
  state.notice = null;
  renderNotice();
  enableActions();
  $('announcement').textContent = t('saving');
  try {
    await action();
    return true;
  } catch (error) {
    if (error.status === 409 && state.selected) {
      const current = state.selected;
      showError(error, 'reviewConflict', () => selectCase(current, false));
    } else {
      showError(error, 'saveFailed');
    }
    return false;
  } finally {
    state.mutating = false;
    enableActions();
  }
}

function clearSelection() {
  state.detailRequest++;
  state.loadingDetail = false;
  state.selected = null;
  state.case = null;
  state.mobileDetail = false;
  if (state.toast?.id === 'reviewToast') state.toast = null;
  $('reviewToast').textContent = '';
  showDetailState();
}

function clearFilters() {
  state.eligibilityFilter = '';
  $('statusFilter').value = '';
  $('priorityFilter').value = '';
  $('searchInput').value = '';
  renderEligibilityChips();
  filter();
}

function filter() {
  renderQueue();
  if (state.selected && !filteredCases().some((c) => c.case_id === state.selected)) clearSelection();
}

function renderScenario() {
  $('scenarioOptions').innerHTML = scenarios.map((scenario, index) =>
    '<button type="button" class="scenario" data-scenario="' + index + '"' +
    (state.orders.some((order) => order.order_number === scenario.order) ? '' : ' disabled') +
    '><span class="metric-icon ' + scenario.tone + '">' + icon(scenario.icon) +
    '</span><span><strong>' + esc(t(scenario.key)) + '</strong><small>' + esc(t(scenario.key + 'Description')) +
    '</small></span><span class="direction-arrow">' + icon('arrow') + '</span></button>'
  ).join('');
  $('scenarioNotice').hidden = !state.scenario;
  if (state.scenario) {
    $('scenarioNotice').textContent = t(state.scenario.key) + ' · ' + t(state.scenario.key + 'Description');
  }
  renderSimulatorPresets();
}

function startScenario(index) {
  state.scenario = scenarios[index];
  const s = state.scenario;
  $('intakeOrderSelect').value = s.order;
  $('intakeReason').value = s.reason;
  $('intakeCondition').value = s.condition;
  $('intakeLanguage').value = s.lang || state.locale;
  $('intakePhoto').checked = Boolean(s.photo);
  $('intakeExchange').checked = Boolean(s.exchange);
  $('intakeNote').value = '';
  if ($('tourDialog').open) $('tourDialog').close();
  renderOrderSnapshot();
  renderScenario();
  showView('intake');
  void runSimulation();
}

async function createCase(event) {
  event.preventDefault();
  const payload = buildIntakePayload();
  let created;
  if (!await mutate(async () => {
    ({ case: created } = await api('/api/cases', { method: 'POST', body: JSON.stringify(payload) }));
  })) return;
  $('intakeNote').value = '';
  state.scenario = null;
  renderScenario();
  clearFilters();
  state.selected = created.case_id;
  state.case = null;
  state.mobileDetail = true;
  await loadWorkspace();
  showView('queue');
  await selectCase(created.case_id, true);
  setToast('reviewToast', 'caseSaved');
}

async function reviewCase(decision) {
  if (!state.case || state.case.status === 'CLOSED') return;
  if (decision === 'CLOSE' && !window.confirm(t('confirmClose'))) return;
  const caseId = state.case.case_id;
  const payload = state.hosted ? { decision } : {
    decision,
    response_text: $('responseDraftEditor').value,
    reviewer_note: $('reviewerNoteInput').value,
  };
  if (decision === 'CLOSE') delete payload.response_text;
  payload.expected_version = state.case.review_version;
  let updated;
  if (!await mutate(async () => {
    ({ case: updated } = await api('/api/cases/' + encodeURIComponent(caseId) + '/review', {
      method: 'POST', body: JSON.stringify(payload),
    }));
  })) return;
  if (state.selected === caseId) {
    state.case = updated;
    $('reviewerNoteInput').value = '';
    renderCase();
    updateDraftEditor();
  }
  await loadWorkspace();
  filter();
  setToast('reviewToast', 'reviewSaved');
}

async function savePolicy(event) {
  event.preventDefault();
  if (!state.policy || state.hosted) return;
  const payload = readPolicyFormPayload();
  if (await mutate(() => api('/api/policy', { method: 'PUT', body: JSON.stringify(payload) }))) {
    await loadWorkspace();
    setToast('policyToast', 'policySaved');
  }
}

async function performResetDemo() {
  if ($('confirmResetDialog').open) $('confirmResetDialog').close();
  if (state.hosted) return;
  if (await mutate(() => api('/api/demo/reset', { method: 'POST' }))) {
    clearFilters();
    clearSelection();
    state.simulation = null;
    await loadWorkspace();
    setToast('policyToast', 'resetDone');
  }
}

async function copyDraft() {
  const text = $('responseDraftEditor').value;
  try {
    await navigator.clipboard.writeText(text);
    $('copyDraftLabel').textContent = t('draftCopied');
    setTimeout(() => { $('copyDraftLabel').textContent = t('copyDraft'); }, 1800);
  } catch {
    setToast('reviewToast', 'copyFailed');
  }
}

function handleOnboardingClick(step) {
  if (step === 'analytics') {
    $('analyticsAnchor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else if (step === 'workbench') {
    showView('queue');
    const target = (state.cases || []).find((c) => c.order_number === 'SYN-1002') || (state.cases || [])[0];
    if (target) void selectCase(target.case_id, true);
  } else if (step === 'simulator') {
    startScenario(0);
  } else if (step === 'policy') {
    showView('policy');
    applyPolicyPreset('retention');
  }
}

function init() {
  document.querySelectorAll('[data-icon]').forEach((node) => {
    node.innerHTML = icon(node.dataset.icon);
  });
  root.dataset.theme = preferences('smart-returns-theme') === 'light' ? 'light' : 'dark';
  const locale = preferences('smart-returns-locale') === 'ar' ? 'ar' : 'en';
  state.onboardingDismissed = preferences('smart-returns-onboard-hidden') === '1';
  $('onboardingStrip').hidden = state.onboardingDismissed;
  $('intakeLanguage').value = locale;
  initLocale(locale);

  $('themeToggle').addEventListener('click', () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    preferences('smart-returns-theme', theme);
  });

  $('localeToggle').addEventListener('click', () => {
    const lang = state.locale === 'en' ? 'ar' : 'en';
    preferences('smart-returns-locale', lang);
    initLocale(lang);
  });

  document.querySelectorAll('[data-view], [data-go]').forEach((node) => {
    node.addEventListener('click', () => showView(node.dataset.view || node.dataset.go));
  });
  document.querySelector('.brand').addEventListener('click', (e) => {
    e.preventDefault();
    showView('overview');
  });

  $('dismissOnboardingBtn').addEventListener('click', () => {
    state.onboardingDismissed = true;
    $('onboardingStrip').hidden = true;
    preferences('smart-returns-onboard-hidden', '1');
  });

  document.querySelectorAll('[data-onboard]').forEach((btn) => {
    btn.addEventListener('click', () => handleOnboardingClick(btn.dataset.onboard));
  });

  // Chart interactive drill-downs
  $('distributionChart').addEventListener('click', (e) => {
    const target = e.target.closest('[data-jump-elig]');
    if (!target) return;
    clearFilters();
    state.eligibilityFilter = target.dataset.jumpElig;
    renderEligibilityChips();
    filter();
    showView('queue');
  });

  $('reasonChart').addEventListener('click', (e) => {
    const target = e.target.closest('[data-jump-reason]');
    if (!target) return;
    clearFilters();
    $('searchInput').value = t(target.dataset.jumpReason);
    filter();
    showView('queue');
  });

  // Queue filters & selection
  $('eligibilityChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-elig-chip]');
    if (!btn) return;
    state.eligibilityFilter = btn.dataset.eligChip;
    renderEligibilityChips();
    filter();
  });
  ['statusFilter', 'priorityFilter', 'sortFilter'].forEach((id) => $(id).addEventListener('change', filter));
  $('searchInput').addEventListener('input', filter);
  $('clearFiltersBtn').addEventListener('click', clearFilters);
  $('emptyResetFiltersBtn').addEventListener('click', clearFilters);

  $('caseList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-case-id]');
    if (btn) void selectCase(btn.dataset.caseId, true);
  });

  $('backToQueueBtn').addEventListener('click', () => {
    state.mobileDetail = false;
    showDetailState();
  });

  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => {
      state.draftLanguage = button.dataset.lang;
      updateDraftEditor();
    });
  });

  $('responseDraftEditor').addEventListener('input', () => {
    $('draftCharCount').textContent = t('charCount', { count: num($('responseDraftEditor').value.length) });
  });
  $('copyDraftBtn').addEventListener('click', () => { void copyDraft(); });

  document.querySelectorAll('[data-decision]').forEach((button) => {
    button.addEventListener('click', () => { void reviewCase(button.dataset.decision); });
  });

  // Guided Tour Modal
  const openTour = () => { renderScenario(); $('tourDialog').showModal(); };
  $('tourBtn').addEventListener('click', openTour);
  $('tourToolbarBtn').addEventListener('click', openTour);
  $('closeTour').addEventListener('click', () => { $('tourDialog').close(); });
  $('scenarioOptions').addEventListener('click', (e) => {
    const button = e.target.closest('[data-scenario]');
    if (button) startScenario(Number(button.dataset.scenario));
  });

  // Simulator controls
  $('simulatorPresets').addEventListener('click', (e) => {
    const button = e.target.closest('[data-sim-preset]');
    if (button) startScenario(Number(button.dataset.simPreset));
  });
  ['intakeOrderSelect', 'intakeReason', 'intakeCondition', 'intakeLanguage', 'intakePhoto', 'intakeExchange'].forEach((id) => {
    $(id).addEventListener('change', () => {
      if (id === 'intakeOrderSelect') renderOrderSnapshot();
      scheduleSimulation();
    });
  });
  $('simPreviewBody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sim-lang]');
    if (!btn) return;
    state.simDraftLanguage = btn.dataset.simLang;
    renderSimulation();
  });
  $('intakeForm').addEventListener('submit', createCase);

  // Policy Studio
  $('policyPresetBar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pol-preset]');
    if (btn) applyPolicyPreset(btn.dataset.polPreset);
  });
  ['polWindowDays', 'polExchangeBonus', 'polRestockingFee', 'polHighValue', 'polFinalSale', 'polPhotoReasons'].forEach((id) => {
    $(id).addEventListener('input', () => {
      if (state.hosted) return;
      state.whatIfPreset = 'custom';
      document.querySelectorAll('[data-pol-preset]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
      scheduleWhatIf();
    });
  });
  $('policyForm').addEventListener('submit', savePolicy);
  $('resetDemoBtn').addEventListener('click', () => {
    if (!state.hosted) $('confirmResetDialog').showModal();
  });
  $('cancelResetBtn').addEventListener('click', () => { $('confirmResetDialog').close(); });
  $('cancelResetX').addEventListener('click', () => { $('confirmResetDialog').close(); });
  $('confirmResetBtn').addEventListener('click', () => { void performResetDemo(); });

  // Notice & Keyboard shortcuts
  $('retryBtn').addEventListener('click', () => {
    const retry = state.notice?.retry;
    state.notice = null;
    renderNotice();
    if (retry) void retry();
  });
  $('dismissNoticeBtn').addEventListener('click', () => {
    state.notice = null;
    renderNotice();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      if (state.view !== 'queue') showView('queue', false);
      e.preventDefault();
      $('searchInput').focus();
    }
  });

  void loadWorkspace();
}

init();
