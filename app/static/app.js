'use strict';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const views = ['overview', 'queue', 'intake', 'policy'];
const statuses = ['PENDING_HUMAN_REVIEW', 'APPROVED_FOR_SEND', 'EXCHANGE_APPROVED', 'AWAITING_CUSTOMER_INFO', 'ESCALATED', 'DECLINED_REVIEWED', 'CLOSED'];
const eligibilities = ['ELIGIBLE', 'EXCHANGE_RECOMMENDED', 'CONDITIONAL_REVIEW', 'INELIGIBLE'];
const reasons = ['changed_mind', 'wrong_size', 'color_mismatch', 'damaged_in_transit', 'defective_item', 'style_preference', 'wrong_item_received', 'other'];
const conditions = ['unworn_with_tags', 'unopened', 'defective_reported', 'used_missing_tags'];
const filterIds = ['statusFilter', 'eligibilityFilter', 'priorityFilter'];
const scenarios = [
  { key: 'scenarioDefect', order: 'SYN-1004', reason: 'defective_item', condition: 'defective_reported', icon: 'shield' },
  { key: 'scenarioExchange', order: 'SYN-1002', reason: 'wrong_size', condition: 'unworn_with_tags', exchange: true, icon: 'return' },
  { key: 'scenarioPriority', order: 'SYN-1006', reason: 'color_mismatch', condition: 'unworn_with_tags', photo: true, icon: 'clock' },
];

const iconPaths = {
  return: '<path d="M9 9H4V4m0 5a8 8 0 1 1 0 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  queue: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 14h10"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  shield: '<path d="M12 21s7-3 7-9V6l-7-3-7 3v6c0 6 7 9 7 9z"/><path d="m9 12 2 2 4-4"/>',
  play: '<path d="M8 5v14l11-7z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h12m3 6h-5v4h5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  moon: '<path d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11z"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 5 5"/>',
  clipboard: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M9 11h6m-6 4h6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
};

const tone = {
  ELIGIBLE: 'green', EXCHANGE_RECOMMENDED: 'sky', CONDITIONAL_REVIEW: 'gold', INELIGIBLE: 'rose',
  PENDING_HUMAN_REVIEW: 'gold', APPROVED_FOR_SEND: 'green', EXCHANGE_APPROVED: 'sky',
  AWAITING_CUSTOMER_INFO: 'gold', ESCALATED: 'lilac', DECLINED_REVIEWED: 'rose',
  HIGH: 'gold', NORMAL: 'neutral',
};

const state = {
  locale: 'en', view: 'overview', summary: null, policy: null, hosted: false,
  cases: null, orders: [], selected: null, case: null, draftLanguage: 'en',
  detailRequest: 0, loadingDetail: false, loading: false, mutating: false,
  scenario: null, notice: null, toast: null,
};

function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + iconPaths[name] + '</svg>';
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function t(key, values = {}) {
  const message = translations[state.locale][key] ?? translations.en[key] ?? key;
  return message.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

function num(value) {
  return new Intl.NumberFormat(state.locale === 'ar' ? 'ar-EG' : 'en', { maximumFractionDigits: 2 }).format(value);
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
    // The controls remain usable even when storage is unavailable.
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
  document.querySelectorAll('[data-t]').forEach((node) => { node.textContent = t(node.dataset.t); });
  document.querySelectorAll('[data-label]').forEach((node) => node.setAttribute('aria-label', t(node.dataset.label)));
  document.querySelectorAll('[data-placeholder]').forEach((node) => { node.placeholder = t(node.dataset.placeholder); });
  $('viewName').textContent = t(state.view);
  $('policyDescription').textContent = t(state.hosted ? 'policyReadOnly' : 'policyIntro');
  setTheme(root.dataset.theme);
  populateOptions();
  renderDashboard();
  renderQueue();
  showDetailState();
  renderCase();
  renderScenario();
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
  if (state.toast) $(state.toast.id).textContent = '';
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
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  if (view === 'queue' && !state.selected && state.cases?.length) {
    const first = filteredCases()[0];
    if (first) void selectCase(first.case_id);
  }
}

function badge(key) {
  const label = esc(t(key));
  const color = tone[key] || 'neutral';
  return '<span class="badge ' + color + '"><span class="badge-dot" aria-hidden="true"></span>' + label + '</span>';
}

function chart(id, counts, formatter) {
  const entries = Object.entries(counts).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    $(id).innerHTML = '<li class="chart-empty">' + esc(t('emptyChart')) + '</li>';
    return;
  }
  const max = entries[0][1];
  $(id).innerHTML = entries.map(([key, value]) => {
    const label = esc(t(key));
    return '<li class="chart-row"><div><span>' + label + '</span><strong>' + esc(formatter(value)) +
      '</strong></div><meter min="0" max="' + max + '" value="' + value + '" aria-hidden="true" class="' +
      (tone[key] || 'sky') + '"></meter></li>';
  }).join('');
}

function renderDashboard() {
  $('overviewData').setAttribute('aria-busy', String(state.loading));
  const s = state.summary;
  if (!s) {
    ['reasonChart', 'distributionChart', 'exchangeChart', 'refundChart'].forEach((id) => {
      $(id).innerHTML = '<li class="chart-empty">' + esc(t(state.loading ? 'loadingCases' : 'emptyChart')) + '</li>';
    });
    return;
  }
  $('kpiTotal').textContent = num(s.total_cases);
  $('kpiPending').textContent = num(s.pending_human_review);
  $('kpiValidated').textContent = new Intl.NumberFormat(state.locale === 'ar' ? 'ar-EG' : 'en', {
    style: 'percent', maximumFractionDigits: 1,
  }).format(s.auto_validated_rate / 100);
  $('kpiRetention').textContent = money(s.exchange_retention_potential);
  $('kpiExposure').textContent = money(s.refund_exposure_total);
  chart('reasonChart', s.by_reason, num);
  chart('distributionChart', s.by_eligibility, num);
  chart('exchangeChart', Object.fromEntries(Object.entries(s.financial_by_eligibility).map(([key, value]) => [key, value.exchange_retention])), money);
  chart('refundChart', Object.fromEntries(Object.entries(s.financial_by_eligibility).map(([key, value]) => [key, value.refund_exposure])), money);
}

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
  fillSelect('eligibilityFilter', localized(eligibilities), true);
  fillSelect('priorityFilter', localized(['HIGH', 'NORMAL']), true);
  fillSelect('intakeReason', localized(reasons));
  fillSelect('intakeCondition', localized(conditions));
  fillSelect('intakeOrderSelect', state.orders.map((o) => [
    o.order_number, [o.order_number, o.item_name, money(o.order_amount)].join(' · '),
  ]));
}

function filteredCases() {
  const [status, eligibility, priority] = filterIds.map((id) => $(id).value);
  const search = $('searchInput').value.trim().toLowerCase();
  return (state.cases || []).filter((c) =>
    (!status || c.status === status) &&
    (!eligibility || c.eligibility === eligibility) &&
    (!priority || c.priority === priority) &&
    (!search || [c.case_id, c.order_number, c.customer_name, c.item_name].some((value) => value.toLowerCase().includes(search)))
  );
}

function renderQueue() {
  const cases = filteredCases();
  const hasCases = cases.length > 0;
  $('queueState').hidden = hasCases;
  $('queueState').textContent = t(state.loading && !state.cases ? 'loadingCases' : !state.cases && state.notice ? 'loadFailed' : 'emptyQueue');
  $('caseTableWrap').hidden = !hasCases;
  $('caseCount').textContent = state.cases ? num(cases.length) : '';
  $('caseTableBody').innerHTML = cases.map((c) => {
    const selected = c.case_id === state.selected;
    return '<tr data-case-id="' + esc(c.case_id) + '" class="' + (selected ? 'selected' : '') + '">' +
      '<td><button class="case-link" type="button"' + (selected ? ' aria-current="true"' : '') + ' dir="ltr">' + esc(c.case_id) + '</button>' +
      '<small><bdi>' + esc(c.order_number) + '</bdi> · <bdi>' + esc(c.channel) + '</bdi></small></td>' +
      '<td><strong dir="auto">' + esc(c.customer_name) + '</strong><small dir="auto">' + esc(c.item_name) + '</small></td>' +
      '<td>' + badge(c.eligibility) + '</td><td>' + badge(c.status) + '</td><td>' + badge(c.priority) +
      '</td><td class="table-amount">' + esc(money(c.order_amount)) + '</td></tr>';
  }).join('');
}

function selectTag(caseId) {
  document.querySelectorAll('#caseTableBody tr').forEach((row) => {
    const active = row.dataset.caseId === caseId;
    row.classList.toggle('selected', active);
    const button = row.querySelector('button');
    if (active) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function showDetailState() {
  $('detailEmpty').hidden = Boolean(state.case) && !state.loadingDetail;
  $('detailEmpty').textContent = t(state.loadingDetail ? 'loadingCase' : 'chooseCase');
  $('detailContent').hidden = !state.case || state.loadingDetail;
  $('detailPanel').setAttribute('aria-busy', String(state.loadingDetail));
}

async function selectCase(caseId, moveFocus = false) {
  if (state.mutating) return;
  if (state.case?.case_id === caseId && !state.loadingDetail) {
    if (moveFocus && innerWidth <= 1180) $('detailCaseTitle').focus();
    return;
  }
  const request = ++state.detailRequest;
  state.selected = caseId;
  state.case = null;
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
      selectTag(null);
      showError(error, 'loadFailed', () => selectCase(caseId, moveFocus));
    }
  } finally {
    if (request === state.detailRequest) {
      state.loadingDetail = false;
      showDetailState();
      renderCase();
      if (moveFocus && state.case && innerWidth <= 1180) $('detailCaseTitle').focus();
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

function renderCase() {
  const c = state.case;
  if (!c) return;
  $('detailOrderMeta').textContent = [c.case_id, c.order_number, c.channel].join(' · ');
  $('detailCaseTitle').textContent = c.customer_name;
  $('detailItem').textContent = c.item_name + ' · ' + c.item_category;
  $('detailBadges').innerHTML = badge(c.eligibility) + badge(c.status) +
    '<span class="priority-label">' + esc(t('priority')) + ' ' + badge(c.priority) + '</span>';
  $('recommendationTitle').textContent = t(c.recommended_action);
  const key = 'recommend' + c.recommended_action;
  $('detailRecommendation').textContent = translations.en[key] ? t(key) : c.summary_reason;
  $('detailReason').textContent = t(c.reason) + ' · ' + t(c.item_condition);
  $('detailCustomerNote').textContent = c.customer_note || t('noNote');
  $('detailRuleList').innerHTML = c.rule_checks.map((r) =>
    '<li><span class="rule-mark ' + (r.passed ? 'green' : 'gold') + '" aria-label="' +
    esc(t(r.passed ? 'pass' : 'flag')) + '">' + (r.passed ? '✓' : '!') + '</span><span><strong>' +
    esc(t(r.rule)) + '</strong><small>' + esc(ruleDetail(r, c)) + '</small></span></li>'
  ).join('');
  const fin = c.financial_impact;
  const figures = [
    ['orderAmount', fin.order_amount], ['refunds', fin.refund_exposure],
    ['exchangeCredit', fin.exchange_credit], ['restockingFee', fin.restocking_fee],
  ];
  $('detailFinanceGrid').innerHTML = figures.map(([key, value]) =>
    '<div><span>' + esc(t(key)) + '</span><strong>' + esc(money(value)) + '</strong></div>'
  ).join('');
  const events = c.events || [];
  const date = new Intl.DateTimeFormat(state.locale === 'ar' ? 'ar-EG' : 'en', { dateStyle: 'medium', timeStyle: 'short' });
  $('detailAuditList').innerHTML = events.length ? [...events].reverse().map((e) =>
    '<li><span class="event-dot" aria-hidden="true"></span><div><strong>' + esc(t(e.event_type)) +
    '</strong><p dir="auto">' + esc(eventDetail(e)) + '</p><small>' + esc(t(e.actor)) + ' · <time datetime="' +
    esc(e.created_at) + '">' + esc(date.format(new Date(e.created_at))) + '</time></small></div></li>'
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
  document.querySelectorAll('[data-lang]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.lang === lang)));
}

function populatePolicy() {
  const p = state.policy;
  $('polMerchantName').value = p.merchant_name;
  $('polCurrency').value = p.currency;
  $('polWindowDays').value = p.return_window_days;
  $('polExchangeBonus').value = p.exchange_bonus_percent;
  $('polRestockingFee').value = p.restocking_fee_percent;
  $('polHighValue').value = p.high_value_threshold;
  $('polFinalSale').value = p.final_sale_categories.join(', ');
  $('polPhotoReasons').value = p.require_photo_reasons.join(', ');
}

function reflectMode() {
  ['savePolicyBtn', 'resetDemoBtn', 'intakeNoteLabel', 'reviewerNoteInput'].forEach((id) => { $(id).hidden = state.hosted; });
  document.querySelectorAll('#policyForm input').forEach((el) => { el.readOnly = state.hosted; });
  $('responseDraftEditor').readOnly = state.hosted;
  $('policyDescription').textContent = t(state.hosted ? 'policyReadOnly' : 'policyIntro');
}

function enableActions() {
  $('createCaseBtn').disabled = state.loading || state.mutating || !state.orders.length;
  $('savePolicyBtn').disabled = state.loading || state.mutating || !state.policy || state.hosted;
  $('resetDemoBtn').disabled = $('savePolicyBtn').disabled;
  document.querySelectorAll('[data-decision]').forEach((btn) => { btn.disabled = state.mutating; });
}

async function loadWorkspace() {
  if (state.loading) return;
  state.loading = true;
  enableActions();
  renderDashboard();
  renderQueue();
  try {
    const [dashboard, cases, orders] = await Promise.all([api('/api/dashboard'), api('/api/cases'), api('/api/orders')]);
    state.summary = dashboard.summary;
    state.policy = dashboard.policy;
    state.hosted = dashboard.hosted === true;
    state.cases = cases.cases;
    state.orders = orders.orders;
    state.notice = null;
    populateOptions();
    populatePolicy();
    reflectMode();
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
    showError(error, 'saveFailed');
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
  if (state.toast?.id === 'reviewToast') state.toast = null;
  $('reviewToast').textContent = '';
  showDetailState();
}

function clearFilters() {
  [...filterIds, 'searchInput'].forEach((id) => { $(id).value = ''; });
}

function filter() {
  renderQueue();
  if (state.selected && !filteredCases().some((c) => c.case_id === state.selected)) clearSelection();
}

function renderScenario() {
  $('scenarioOptions').innerHTML = scenarios.map((scenario, index) =>
    '<button type="button" class="scenario" data-scenario="' + index + '"' +
    (state.orders.some((order) => order.order_number === scenario.order) ? '' : ' disabled') +
    '><span class="metric-icon sky">' + icon(scenario.icon) +
    '</span><span><strong>' + esc(t(scenario.key)) + '</strong><small>' + esc(t(scenario.key + 'Description')) +
    '</small></span><span class="direction-arrow">' + icon('arrow') + '</span></button>'
  ).join('');
  $('scenarioNotice').hidden = !state.scenario;
  if (state.scenario) $('scenarioNotice').textContent = t(state.scenario.key) + ' · ' + t(state.scenario.key + 'Description');
}

function startScenario(index) {
  state.scenario = scenarios[index];
  const s = state.scenario;
  $('intakeOrderSelect').value = s.order;
  $('intakeReason').value = s.reason;
  $('intakeCondition').value = s.condition;
  $('intakeLanguage').value = state.locale;
  $('intakePhoto').checked = Boolean(s.photo);
  $('intakeExchange').checked = Boolean(s.exchange);
  $('intakeNote').value = '';
  $('tourDialog').close();
  renderScenario();
  showView('intake');
}

async function createCase(event) {
  event.preventDefault();
  const payload = {
    order_number: $('intakeOrderSelect').value,
    reason: $('intakeReason').value,
    item_condition: $('intakeCondition').value,
    preferred_language: $('intakeLanguage').value,
    has_photo_evidence: $('intakePhoto').checked,
    prefers_exchange: $('intakeExchange').checked,
    customer_note: state.hosted ? '' : $('intakeNote').value,
  };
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
  await loadWorkspace();
  showView('queue');
  await selectCase(created.case_id);
  if (state.case) $('detailCaseTitle').focus();
  setToast('reviewToast', 'caseSaved');
}

async function reviewCase(decision) {
  if (!state.case) return;
  const caseId = state.case.case_id;
  const payload = state.hosted ? { decision } : {
    decision, response_text: $('responseDraftEditor').value, reviewer_note: $('reviewerNoteInput').value,
  };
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
  }
  await loadWorkspace();
  filter();
  setToast('reviewToast', 'reviewSaved');
}

async function savePolicy(event) {
  event.preventDefault();
  if (!state.policy || state.hosted) return;
  const splitCsv = (id) => $(id).value.split(',').map((entry) => entry.trim()).filter(Boolean);
  const payload = {
    ...state.policy,
    merchant_name: $('polMerchantName').value.trim(), currency: $('polCurrency').value.trim(),
    return_window_days: Number($('polWindowDays').value), exchange_bonus_percent: Number($('polExchangeBonus').value),
    restocking_fee_percent: Number($('polRestockingFee').value), high_value_threshold: Number($('polHighValue').value),
    final_sale_categories: splitCsv('polFinalSale'), require_photo_reasons: splitCsv('polPhotoReasons'),
  };
  if (await mutate(() => api('/api/policy', { method: 'PUT', body: JSON.stringify(payload) }))) {
    await loadWorkspace();
    setToast('policyToast', 'policySaved');
  }
}

async function resetDemo() {
  if (state.hosted || !confirm(t('resetConfirm'))) return;
  if (await mutate(() => api('/api/demo/reset', { method: 'POST' }))) {
    clearFilters();
    clearSelection();
    await loadWorkspace();
    setToast('policyToast', 'resetDone');
  }
}

function init() {
  document.querySelectorAll('[data-t]').forEach((node) => {
    translations.en[node.dataset.t] ??= node.textContent.trim();
  });
  document.querySelectorAll('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon); });
  root.dataset.theme = preferences('smart-returns-theme') === 'light' ? 'light' : 'dark';
  const locale = preferences('smart-returns-locale') === 'ar' ? 'ar' : 'en';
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
  document.querySelector('.brand').addEventListener('click', (event) => { event.preventDefault(); showView('overview'); });
  filterIds.forEach((id) => $(id).addEventListener('change', filter));
  $('searchInput').addEventListener('input', filter);
  $('caseTableBody').addEventListener('click', (event) => {
    const row = event.target.closest('tr[data-case-id]');
    if (row) void selectCase(row.dataset.caseId, true);
  });
  document.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => { state.draftLanguage = button.dataset.lang; updateDraftEditor(); });
  });
  document.querySelectorAll('[data-decision]').forEach((button) => {
    button.addEventListener('click', () => { void reviewCase(button.dataset.decision); });
  });
  $('tourBtn').addEventListener('click', () => { renderScenario(); $('tourDialog').showModal(); });
  $('closeTour').addEventListener('click', () => { $('tourDialog').close(); });
  $('scenarioOptions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-scenario]');
    if (button) startScenario(Number(button.dataset.scenario));
  });
  $('retryBtn').addEventListener('click', () => {
    const retry = state.notice?.retry;
    state.notice = null;
    renderNotice();
    if (retry) void retry();
  });
  $('intakeForm').addEventListener('submit', createCase);
  $('policyForm').addEventListener('submit', savePolicy);
  $('resetDemoBtn').addEventListener('click', resetDemo);
  void loadWorkspace();
}

init();
