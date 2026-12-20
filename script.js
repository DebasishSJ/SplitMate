/* ==========================================================================
   SplitMate – application script
   Sections:
     1. Setup & constants        6. Shared view helpers
     2. Persistence              7. Views (dashboard, groups, group, activity, settings)
     3. Small utilities          8. Forms & modals (group, expense, settlement, member, detail)
     4. Icons & avatars          9. Actions (click handlers) & form submit handlers
     5. Toasts, modals, confirm 10. Router & boot
   Money maths lives in logic.js (integer paise only).
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 1. Setup & constants                                                */
  /* ------------------------------------------------------------------ */
  var L = window.SplitMateLogic;
  var Money = L.Money, Calc = L.Calc, Csv = L.Csv, uid = L.uid, MAX_AMOUNT = L.MAX_AMOUNT;
  var fmt = function (p) { return Money.format(p); };

  var STORAGE_KEY = 'splitmate:v1';
  var EXPENSE_CATEGORIES = [
    { id: 'Food', icon: '🍽️' }, { id: 'Travel', icon: '🚕' }, { id: 'Shopping', icon: '🛍️' },
    { id: 'Rent', icon: '🏠' }, { id: 'Entertainment', icon: '🎬' }, { id: 'Utilities', icon: '💡' },
    { id: 'Other', icon: '📦' }
  ];
  var GROUP_CATEGORIES = [
    { id: 'Trip', icon: '✈️' }, { id: 'Home', icon: '🏡' }, { id: 'College', icon: '🎓' },
    { id: 'Friends', icon: '🎉' }, { id: 'Other', icon: '📌' }
  ];
  var METHOD_LABEL = { equal: 'Split equally', exact: 'Exact amounts', percent: 'By percentage' };
  var TABS = ['expenses', 'balances', 'members', 'settlements'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function catIcon(id) {
    for (var i = 0; i < EXPENSE_CATEGORIES.length; i++) if (EXPENSE_CATEGORIES[i].id === id) return EXPENSE_CATEGORIES[i].icon;
    return '📦';
  }
  function groupIcon(id) {
    for (var i = 0; i < GROUP_CATEGORIES.length; i++) if (GROUP_CATEGORIES[i].id === id) return GROUP_CATEGORIES[i].icon;
    return '📌';
  }

  /* ------------------------------------------------------------------ */
  /* 2. Persistence (LocalStorage)                                       */
  /* ------------------------------------------------------------------ */
  function defaultState() {
    return { version: 1, prefs: { dark: null, userName: 'You' }, groups: [] };
  }

  function sanitize(d) {
    var s = defaultState();
    if (!d || typeof d !== 'object') return s;
    if (d.prefs && typeof d.prefs === 'object') {
      if (typeof d.prefs.dark === 'boolean') s.prefs.dark = d.prefs.dark;
      if (typeof d.prefs.userName === 'string' && d.prefs.userName.trim()) s.prefs.userName = d.prefs.userName.trim().slice(0, 30);
    }
    if (Array.isArray(d.groups)) {
      s.groups = d.groups.filter(function (g) {
        return g && typeof g.id === 'string' && Array.isArray(g.members);
      }).map(function (g) {
        g.expenses = Array.isArray(g.expenses) ? g.expenses.filter(function (e) { return e && e.splits && Number.isInteger(e.amount); }) : [];
        g.settlements = Array.isArray(g.settlements) ? g.settlements.filter(function (t) { return t && Number.isInteger(t.amount); }) : [];
        return g;
      });
    }
    return s;
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? sanitize(JSON.parse(raw)) : defaultState();
    } catch (e) {
      console.warn('SplitMate: could not read saved data, starting fresh.', e);
      return defaultState();
    }
  }

  var state = loadState();
  var saveWarned = false;

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        toast('Could not save – browser storage is full or blocked. Changes will be lost on refresh.', 'error');
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* 3. Small utilities                                                  */
  /* ------------------------------------------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function dateToStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function todayStr() { return dateToStr(new Date()); }
  function daysAgoStr(n) { var d = new Date(); d.setDate(d.getDate() - n); return dateToStr(d); }
  function isValidDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
    var p = s.split('-').map(Number);
    var dt = new Date(p[0], p[1] - 1, p[2]);
    return dt.getFullYear() === p[0] && dt.getMonth() === p[1] - 1 && dt.getDate() === p[2];
  }
  function fmtDate(s) {
    if (!isValidDate(s)) return s || '';
    var p = s.split('-').map(Number);
    return p[2] + ' ' + MONTHS[p[1] - 1] + ' ' + p[0];
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'group'; }

  function getGroup(id) { return state.groups.filter(function (g) { return g.id === id; })[0] || null; }
  function meOf(g) { return g.members.filter(function (m) { return m.isMe; })[0] || null; }
  function memberOf(g, id) { return g.members.filter(function (m) { return m.id === id; })[0] || null; }
  function nameOf(g, id) { var m = memberOf(g, id); return m ? m.name : 'Unknown'; }
  function whoLabel(g, id) { var m = memberOf(g, id); return m ? (m.isMe ? 'You' : m.name) : 'Unknown'; }
  function totalSpent(g) { return g.expenses.reduce(function (s, e) { return s + e.amount; }, 0); }

  function sortTx(list, sort) {
    var k = sort || 'date-desc';
    return list.slice().sort(function (a, b) {
      if (k === 'amount-desc') return b.amount - a.amount || cmpDate(b, a);
      if (k === 'amount-asc') return a.amount - b.amount || cmpDate(b, a);
      if (k === 'date-asc') return cmpDate(a, b);
      return cmpDate(b, a);
    });
  }
  function cmpDate(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.createdAt || a.ts || 0) - (b.createdAt || b.ts || 0);
  }

  function download(filename, text) {
    var blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* ------------------------------------------------------------------ */
  /* 4. Icons & avatars                                                  */
  /* ------------------------------------------------------------------ */
  var ICONS = {
    split: '<path d="M7 7h12M7 17h12M15 3l4 4-4 4M9 13l-4 4 4 4"/>',
    home: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z"/>',
    back: '<path d="M15 18l-6-6 6-6"/>'
  };
  function icon(name, cls) {
    return '<svg class="icon ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }
  function hydrateIcons(root) {
    $$('[data-icon]', root).forEach(function (el) { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon); });
  }
  function avatar(name, cls) {
    var h = 0, s = String(name || '?');
    for (var i = 0; i < s.length; i++) h = (h * 37 + s.charCodeAt(i)) % 360;
    var ini = (s.trim().charAt(0) || '?').toUpperCase();
    return '<span class="avatar ' + (cls || '') + '" style="--h:' + h + '" aria-hidden="true">' + esc(ini) + '</span>';
  }

  /* ------------------------------------------------------------------ */
  /* 5. Toasts, modal, confirm dialog                                    */
  /* ------------------------------------------------------------------ */
  function toast(msg, type) {
    type = type || 'success';
    var el = document.createElement('div');
    el.className = 'toast ' + type;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = icon(type === 'error' ? 'x' : 'check') + '<span>' + esc(msg) + '</span>';
    $('#toasts').appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () { el.classList.remove('show'); setTimeout(function () { el.remove(); }, 260); }, type === 'error' ? 5000 : 3000);
  }

  function openModal(title, body, opts) {
    opts = opts || {};
    var d = $('#modal');
    d.className = opts.wide ? 'wide' : '';
    d.innerHTML = '<div class="modal"><div class="modal-head"><h2>' + esc(title) + '</h2>' +
      '<button type="button" class="icon-btn" data-action="close-modal" aria-label="Close">' + icon('x') + '</button></div>' +
      '<div class="modal-body">' + body + '</div></div>';
    if (!d.open) d.showModal();
    var first = $('[autofocus]', d);
    if (first) setTimeout(function () { first.focus(); }, 30);
    return d;
  }
  function closeModal() { var d = $('#modal'); if (d.open) d.close(); }

  function confirmDialog(o) {
    return new Promise(function (resolve) {
      var d = $('#confirm');
      d.innerHTML = '<div class="modal small"><div class="modal-head"><h2>' + esc(o.title) + '</h2></div><div class="modal-body">' +
        '<p class="muted">' + esc(o.message) + '</p><div class="form-actions" style="margin-top:18px">' +
        '<button type="button" class="btn ghost" data-confirm="no" autofocus>Cancel</button>' +
        '<button type="button" class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-confirm="yes">' + esc(o.confirmText || 'Confirm') + '</button>' +
        '</div></div></div>';
      function done(v) { resolve(v); if (d.open) d.close(); }
      d.onclick = function (e) {
        var b = e.target.closest('[data-confirm]');
        if (b) done(b.dataset.confirm === 'yes');
        else if (e.target === d) done(false);
      };
      d.onclose = function () { resolve(false); };
      d.showModal();
      var f = $('[autofocus]', d); if (f) f.focus();
    });
  }

  /* ------------------------------------------------------------------ */
  /* 6. Shared view helpers                                              */
  /* ------------------------------------------------------------------ */
  var ui = {
    groupQuery: '',
    gfGroupId: null,
    gf: { q: '', category: '', member: '', from: '', to: '', sort: 'date-desc' },
    af: { q: '', groupId: '', category: '', sort: 'date-desc' }
  };
  function resetGroupFilters() { ui.gf = { q: '', category: '', member: '', from: '', to: '', sort: 'date-desc' }; }

  function balanceChip(net, labels) {
    labels = labels || ['gets', 'owes'];
    if (net > 0) return '<span class="amt get">' + labels[0] + ' ' + fmt(net) + '</span>';
    if (net < 0) return '<span class="amt owe">' + labels[1] + ' ' + fmt(-net) + '</span>';
    return '<span class="amt even">settled up</span>';
  }

  function emptyState(artIcon, title, text, buttonsHtml, compact) {
    return '<div class="empty' + (compact ? ' compact' : '') + '"><div class="empty-art">' + artIcon + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' +
      (buttonsHtml ? '<div class="btn-row">' + buttonsHtml + '</div>' : '') + '</div>';
  }

  function selectOptions(items, selected, getVal, getLabel) {
    return items.map(function (it) {
      var v = getVal(it);
      return '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(getLabel(it)) + '</option>';
    }).join('');
  }
  var SORT_OPTIONS = [['date-desc', 'Newest first'], ['date-asc', 'Oldest first'], ['amount-desc', 'Amount: high to low'], ['amount-asc', 'Amount: low to high']];
  function sortSelect(scope, current) {
    return '<select data-filter="' + scope + ':sort" aria-label="Sort">' + selectOptions(SORT_OPTIONS, current, function (o) { return o[0]; }, function (o) { return o[1]; }) + '</select>';
  }
  function categorySelect(scope, current) {
    return '<select data-filter="' + scope + ':category" aria-label="Filter by category"><option value="">All categories</option>' +
      selectOptions(EXPENSE_CATEGORIES, current, function (c) { return c.id; }, function (c) { return c.icon + ' ' + c.id; }) + '</select>';
  }

  function expenseRow(g, e, showGroup) {
    var me = meOf(g), side = '';
    if (me) {
      var diff = (e.paidBy === me.id ? e.amount : 0) - (e.splits[me.id] || 0);
      if (diff > 0) side = '<small class="get">you lent ' + fmt(diff) + '</small>';
      else if (diff < 0) side = '<small class="owe">you borrowed ' + fmt(-diff) + '</small>';
      else side = '<small class="muted">' + (e.splits[me.id] || e.paidBy === me.id ? 'no balance change' : 'not involved') + '</small>';
    }
    return '<button type="button" class="tx" data-action="view-expense" data-group="' + g.id + '" data-id="' + e.id + '">' +
      '<span class="tx-icon">' + catIcon(e.category) + '</span>' +
      '<span class="tx-main"><strong>' + esc(e.title) + '</strong><small>' + esc(whoLabel(g, e.paidBy)) + ' paid · ' + fmtDate(e.date) + ' · ' + esc(e.category) + (showGroup ? ' · ' + esc(g.name) : '') + '</small></span>' +
      '<span class="tx-side"><strong>' + fmt(e.amount) + '</strong>' + side + '</span></button>';
  }

  function settlementRow(g, t, showGroup, deletable) {
    return '<div class="tx static"><span class="tx-icon">🤝</span>' +
      '<span class="tx-main"><strong>' + esc(whoLabel(g, t.from)) + (memberOf(g, t.from) && memberOf(g, t.from).isMe ? ' paid ' : ' paid ') + esc(whoLabel(g, t.to)) + '</strong>' +
      '<small>Settlement · ' + fmtDate(t.date) + (t.note ? ' · ' + esc(t.note) : '') + (showGroup ? ' · ' + esc(g.name) : '') + '</small></span>' +
      '<span class="tx-side"><strong class="get">' + fmt(t.amount) + '</strong></span>' +
      (deletable ? '<button type="button" class="icon-btn danger" data-action="delete-settlement" data-group="' + g.id + '" data-id="' + t.id + '" aria-label="Delete settlement">' + icon('trash') + '</button>' : '') +
      '</div>';
  }

  function allTransactions() {
    var out = [];
    state.groups.forEach(function (g) {
      g.expenses.forEach(function (e) { out.push({ type: 'expense', g: g, e: e, date: e.date, amount: e.amount, ts: e.createdAt || 0 }); });
      g.settlements.forEach(function (t) { out.push({ type: 'settlement', g: g, t: t, date: t.date, amount: t.amount, ts: t.createdAt || 0 }); });
    });
    return out;
  }
  function txRow(it, showGroup) {
    return it.type === 'expense' ? expenseRow(it.g, it.e, showGroup) : settlementRow(it.g, it.t, showGroup, false);
  }

  function payLine(g, t) {
    var fromMe = memberOf(g, t.from) && memberOf(g, t.from).isMe;
    return '<b>' + esc(whoLabel(g, t.from)) + '</b> ' + (fromMe ? 'pay' : 'pays') + ' <b>' + esc(whoLabel(g, t.to)) + '</b> ' + fmt(t.amount);
  }

  /* ------------------------------------------------------------------ */
  /* 7. Views                                                            */
  /* ------------------------------------------------------------------ */

  /* ----- Dashboard ----- */
  function dashboardTotals() {
    var t = { paid: 0, owe: 0, get: 0, groups: state.groups.length, unsettled: 0 };
    state.groups.forEach(function (g) {
      var stats = Calc.memberStats(g);
      var me = meOf(g);
      if (me) { var s = stats[me.id]; t.paid += s.paid; t.owe += s.owes; t.get += s.receives; }
      if (Object.keys(stats).some(function (id) { return stats[id].net !== 0; })) t.unsettled++;
    });
    return t;
  }

  function viewDashboard() {
    if (!state.groups.length) {
      return '<div class="page-head"><div><h1>Welcome to SplitMate 👋</h1><p class="muted">Split bills with friends, roommates and travel groups – without the awkward maths.</p></div></div>' +
        emptyState('👥', 'Create your first group', 'Add the people you share expenses with, record a bill and SplitMate will work out who owes whom.',
          '<button type="button" class="btn primary" data-action="new-group">' + icon('plus') + 'Create a group</button>' +
          '<button type="button" class="btn ghost" data-action="load-demo">Try with sample data</button>');
    }
    var t = dashboardTotals();
    var txs = sortTx(allTransactions(), 'date-desc').slice(0, 7);

    var overview = state.groups.map(function (g) {
      var stats = Calc.memberStats(g), plan = Calc.settlementPlan(g), me = meOf(g);
      if (!plan.length) return '';
      var lines = plan.slice(0, 3).map(function (p) { return '<li>' + payLine(g, p) + '</li>'; }).join('');
      if (plan.length > 3) lines += '<li>+ ' + (plan.length - 3) + ' more…</li>';
      return '<a class="ob-group" href="#/group/' + g.id + '/balances"><div class="ob-head"><strong>' + groupIcon(g.category) + ' ' + esc(g.name) + '</strong>' +
        (me ? balanceChip(stats[me.id].net, ['you get', 'you owe']) : '') + '</div><ul class="ob-lines">' + lines + '</ul></a>';
    }).join('');

    return '<div class="page-head"><div><h1>Hello, ' + esc(state.prefs.userName) + ' 👋</h1><p class="muted">Here is where your shared expenses stand.</p></div>' +
      '<div class="head-actions"><button type="button" class="btn ghost" data-action="new-group">' + icon('plus') + 'New group</button>' +
      '<button type="button" class="btn primary" data-action="new-expense">' + icon('plus') + 'Add expense</button></div></div>' +
      '<section class="stats" aria-label="Summary">' +
      stat('Total you paid', fmt(t.paid), 'across all groups') +
      stat('You owe', fmt(t.owe), t.owe ? 'to settle up' : 'nothing to pay', 'owe') +
      stat('You are owed', fmt(t.get), t.get ? 'waiting to receive' : 'nothing pending', 'get') +
      stat('Active groups', String(t.groups), t.unsettled ? t.unsettled + ' with open balances' : 'all settled up') +
      '</section>' +
      '<div class="two-col"><section class="card"><div class="card-head"><h3>Outstanding balances</h3></div>' +
      (overview || emptyState('🎉', 'All settled up', 'Nobody owes anybody anything right now.', '', true)) + '</section>' +
      '<section class="card"><div class="card-head"><h3>Recent transactions</h3><a class="link" href="#/activity">View all</a></div>' +
      (txs.length ? '<div class="list">' + txs.map(function (it) { return txRow(it, true); }).join('') + '</div>' :
        emptyState('🧾', 'No transactions yet', 'Add an expense to a group and it will show up here.', '<button type="button" class="btn primary sm" data-action="new-expense">Add expense</button>', true)) +
      '</section></div>';
  }
  function stat(label, value, sub, cls) {
    return '<div class="stat ' + (cls || '') + '"><span class="stat-label">' + esc(label) + '</span><strong class="stat-value">' + esc(value) + '</strong><span class="stat-sub">' + esc(sub) + '</span></div>';
  }

  /* ----- Groups list ----- */
  function filteredGroups() {
    var q = ui.groupQuery.trim().toLowerCase();
    return state.groups.filter(function (g) {
      if (!q) return true;
      return (g.name + ' ' + g.category + ' ' + g.members.map(function (m) { return m.name; }).join(' ')).toLowerCase().indexOf(q) !== -1;
    });
  }
  function groupCard(g) {
    var stats = Calc.memberStats(g), me = meOf(g);
    var net = me ? stats[me.id].net : 0;
    var more = g.members.length > 5 ? '<span class="avatar more">+' + (g.members.length - 5) + '</span>' : '';
    return '<a class="group-card" href="#/group/' + g.id + '"><div class="gc-top"><span class="gc-icon">' + groupIcon(g.category) + '</span><div><h3>' + esc(g.name) + '</h3>' +
      '<small class="muted">' + esc(g.category) + ' · ' + plural(g.members.length, 'member') + ' · ' + plural(g.expenses.length, 'expense') + '</small></div></div>' +
      '<div class="gc-stats"><div><small>Total spent</small><strong>' + fmt(totalSpent(g)) + '</strong></div><div><small>Your balance</small>' + balanceChip(net, ['you get', 'you owe']) + '</div></div>' +
      '<div class="avatars">' + g.members.slice(0, 5).map(function (m) { return avatar(m.name); }).join('') + more + '</div></a>';
  }
  function groupListHtml() {
    var list = filteredGroups();
    if (!list.length) return emptyState('🔍', 'No groups found', 'Nothing matches "' + ui.groupQuery + '". Try a different search.', '', true);
    return '<div class="group-grid">' + list.map(groupCard).join('') + '</div>';
  }
  function viewGroups() {
    var head = '<div class="page-head"><div><h1>Groups</h1><p class="muted">' + (state.groups.length ? plural(state.groups.length, 'group') : 'Trips, flats, friends – keep each one separate.') + '</p></div>' +
      '<div class="head-actions"><button type="button" class="btn primary" data-action="new-group">' + icon('plus') + 'New group</button></div></div>';
    if (!state.groups.length) {
      return head + emptyState('👥', 'No groups yet', 'Create a group for a trip, your flat or a friend circle, then add the people in it.',
        '<button type="button" class="btn primary" data-action="new-group">' + icon('plus') + 'Create a group</button><button type="button" class="btn ghost" data-action="load-demo">Try with sample data</button>');
    }
    return head + '<div class="toolbar"><div class="search grow">' + icon('search') + '<input type="search" data-filter="groups:q" placeholder="Search groups or members" value="' + esc(ui.groupQuery) + '" aria-label="Search groups"></div></div>' +
      '<div id="group-list">' + groupListHtml() + '</div>';
  }

  /* ----- Single group ----- */
  function filterExpenses(g, f) {
    var q = f.q.trim().toLowerCase();
    return g.expenses.filter(function (e) {
      if (q && (e.title + ' ' + (e.description || '') + ' ' + e.category + ' ' + nameOf(g, e.paidBy)).toLowerCase().indexOf(q) === -1) return false;
      if (f.category && e.category !== f.category) return false;
      if (f.member && e.paidBy !== f.member && !Object.prototype.hasOwnProperty.call(e.splits, f.member)) return false;
      if (f.from && e.date < f.from) return false;
      if (f.to && e.date > f.to) return false;
      return true;
    });
  }
  function expenseListHtml(g) {
    if (!g.expenses.length) {
      return emptyState('🧾', 'No expenses yet', 'Add the first bill for this group – dinner, tickets, rent, anything shared.', '<button type="button" class="btn primary" data-action="new-expense" data-group="' + g.id + '">' + icon('plus') + 'Add expense</button>');
    }
    var list = sortTx(filterExpenses(g, ui.gf), ui.gf.sort);
    if (!list.length) {
      return emptyState('🔍', 'No matching expenses', 'Try changing or clearing your filters.', '<button type="button" class="btn ghost sm" data-action="clear-filters" data-scope="gf">Clear filters</button>', true);
    }
    return '<p class="result-count">' + plural(list.length, 'expense') + ' · ' + fmt(list.reduce(function (s, e) { return s + e.amount; }, 0)) + ' total</p>' +
      '<div class="card" style="padding:8px 12px"><div class="list">' + list.map(function (e) { return expenseRow(g, e, false); }).join('') + '</div></div>';
  }

  function viewGroup(g, tab) {
    if (TABS.indexOf(tab) === -1) tab = 'expenses';
    if (ui.gfGroupId !== g.id) { resetGroupFilters(); ui.gfGroupId = g.id; }
    var stats = Calc.memberStats(g), me = meOf(g);
    var mine = me ? stats[me.id] : null;

    var head = '<a class="back" href="#/groups">' + icon('back') + 'All groups</a>' +
      '<div class="group-head"><span class="gc-icon">' + groupIcon(g.category) + '</span><div class="titles"><h1>' + esc(g.name) + '</h1>' +
      '<p class="muted">' + esc(g.category) + ' · ' + g.members.map(function (m) { return esc(m.name); }).join(', ') + '</p></div>' +
      '<div class="group-actions">' +
      '<button type="button" class="btn primary" data-action="new-expense" data-group="' + g.id + '">' + icon('plus') + '<span class="lbl">Add expense</span></button>' +
      '<button type="button" class="btn ghost" data-action="new-settlement" data-group="' + g.id + '">' + icon('wallet') + '<span class="lbl">Settle up</span></button>' +
      '<button type="button" class="btn ghost" data-action="export-csv" data-group="' + g.id + '" aria-label="Export CSV">' + icon('download') + '<span class="lbl">Export CSV</span></button>' +
      '<button type="button" class="btn ghost" data-action="edit-group" data-id="' + g.id + '" aria-label="Edit group">' + icon('edit') + '<span class="lbl">Edit</span></button>' +
      '<button type="button" class="btn danger-ghost" data-action="delete-group" data-id="' + g.id + '" aria-label="Delete group">' + icon('trash') + '<span class="lbl">Delete</span></button>' +
      '</div></div>';

    var summary = '<section class="stats">' +
      stat('Total spent', fmt(totalSpent(g)), plural(g.expenses.length, 'expense')) +
      stat('Your share', fmt(mine ? mine.share : 0), 'of all expenses') +
      stat(mine && mine.net < 0 ? 'You owe' : 'You are owed', fmt(mine ? Math.abs(mine.net) : 0), mine && mine.net === 0 ? 'you are settled up' : 'in this group', mine ? (mine.net < 0 ? 'owe' : mine.net > 0 ? 'get' : '') : '') +
      stat('Members', String(g.members.length), plural(g.settlements.length, 'settlement') + ' recorded') +
      '</section>';

    var tabLabels = { expenses: 'Expenses', balances: 'Balances', members: 'Members', settlements: 'Settlements' };
    var tabs = '<nav class="tabs" aria-label="Group sections">' + TABS.map(function (t) {
      return '<a class="tab' + (t === tab ? ' active' : '') + '" href="#/group/' + g.id + '/' + t + '"' + (t === tab ? ' aria-current="page"' : '') + '>' + tabLabels[t] + '</a>';
    }).join('') + '</nav>';

    var body = '';
    if (tab === 'expenses') body = expensesTab(g);
    else if (tab === 'balances') body = balancesTab(g, stats);
    else if (tab === 'members') body = membersTab(g, stats);
    else body = settlementsTab(g);
    return head + summary + tabs + body;
  }

  function expensesTab(g) {
    var f = ui.gf;
    var toolbar = '';
    if (g.expenses.length) {
      toolbar = '<div class="toolbar"><div class="search grow">' + icon('search') + '<input type="search" data-filter="gf:q" placeholder="Search expenses" value="' + esc(f.q) + '" aria-label="Search expenses"></div>' +
        categorySelect('gf', f.category) +
        '<select data-filter="gf:member" aria-label="Filter by member"><option value="">All members</option>' + selectOptions(g.members, f.member, function (m) { return m.id; }, function (m) { return m.name; }) + '</select>' +
        '<input type="date" data-filter="gf:from" value="' + esc(f.from) + '" aria-label="From date" title="From date">' +
        '<input type="date" data-filter="gf:to" value="' + esc(f.to) + '" aria-label="To date" title="To date">' +
        sortSelect('gf', f.sort) + '</div>';
    }
    return toolbar + '<div id="expense-list">' + expenseListHtml(g) + '</div>';
  }

  function balancesTab(g, stats) {
    var plan = Calc.settlementPlan(g), direct = Calc.pairDebts(g);
    var ids = g.members.map(function (m) { return m.id; });
    var rows = ids.map(function (id) {
      var s = stats[id], m = memberOf(g, id);
      return '<div class="bal-row">' + avatar(m.name) + '<div class="who"><strong>' + esc(m.name) + (m.isMe ? ' <em>(you)</em>' : '') + '</strong><small>Paid ' + fmt(s.paid) + ' · Share ' + fmt(s.share) + '</small></div>' + balanceChip(s.net, ['gets back', 'owes']) + '</div>';
    }).join('');

    var planHtml;
    if (!plan.length) {
      planHtml = emptyState('🎉', 'Everyone is settled up', g.expenses.length ? 'All balances are zero – nothing left to pay.' : 'Once you add expenses, the simplest way to settle will appear here.', '', true);
    } else {
      planHtml = plan.map(function (p) {
        return '<div class="plan-row"><div class="flow">' + avatar(nameOf(g, p.from)) + '<span>' + esc(whoLabel(g, p.from)) + '</span>' + icon('arrow') + avatar(nameOf(g, p.to)) + '<span>' + esc(whoLabel(g, p.to)) + '</span></div>' +
          '<span class="plan-amount">' + fmt(p.amount) + '</span>' +
          '<button type="button" class="btn ghost sm" data-action="new-settlement" data-group="' + g.id + '" data-from="' + p.from + '" data-to="' + p.to + '" data-amount="' + p.amount + '">Record payment</button></div>';
      }).join('');
      if (direct.length > plan.length) planHtml += '<p class="note"><span class="savings">' + icon('check') + 'Simplified: ' + direct.length + ' payments → ' + plan.length + '</span></p>';
      planHtml += '<p class="note">These payments settle everyone with the fewest transfers and leave each person\'s final balance unchanged.</p>';
    }

    var directHtml;
    directHtml = direct.length ? direct.map(function (d) {
      var fromMe = memberOf(g, d.from) && memberOf(g, d.from).isMe;
      return '<div class="bal-row"><div class="who"><span><b>' + esc(whoLabel(g, d.from)) + '</b> ' + (fromMe ? 'owe' : 'owes') + ' <b>' + esc(whoLabel(g, d.to)) + '</b></span></div><strong>' + fmt(d.amount) + '</strong></div>';
    }).join('') : '<p class="muted">No outstanding debts between members.</p>';

    return '<div class="two-col"><section class="card"><div class="card-head"><h3>Member balances</h3></div>' + rows + '</section>' +
      '<div><section class="card"><div class="card-head"><h3>Settle up</h3></div>' + planHtml + '</section>' +
      '<section class="card"><div class="card-head"><h3>Who owes whom</h3><span class="badge">before simplifying</span></div>' + directHtml + '</section></div></div>';
  }

  function membersTab(g, stats) {
    return '<div class="member-grid">' + g.members.map(function (m) {
      var s = stats[m.id];
      return '<button type="button" class="member-card" data-action="view-member" data-group="' + g.id + '" data-id="' + m.id + '">' + avatar(m.name, 'lg') +
        '<span class="who"><strong>' + esc(m.name) + (m.isMe ? ' <em>(you)</em>' : '') + '</strong>' + balanceChip(s.net, ['gets back', 'owes']) + '</span></button>';
    }).join('') + '</div>';
  }

  function settlementsTab(g) {
    var head = '<div class="card-head"><h3>Settlement history</h3><button type="button" class="btn ghost sm" data-action="new-settlement" data-group="' + g.id + '">' + icon('plus') + 'Record settlement</button></div>';
    if (!g.settlements.length) {
      return '<section class="card">' + head + emptyState('🤝', 'No settlements yet', 'When someone pays another member back, record it here and balances update instantly.', '', true) + '</section>';
    }
    var list = sortTx(g.settlements, 'date-desc');
    return '<section class="card">' + head + '<div class="list">' + list.map(function (t) { return settlementRow(g, t, false, true); }).join('') + '</div></section>';
  }

  /* ----- Activity (all transactions) ----- */
  function activityListHtml() {
    var f = ui.af, q = f.q.trim().toLowerCase();
    var all = allTransactions();
    if (!all.length) return emptyState('🧾', 'No transactions yet', 'Expenses and settlements from all your groups will be listed here.', '<button type="button" class="btn primary" data-action="new-expense">' + icon('plus') + 'Add expense</button>');
    var list = all.filter(function (it) {
      if (f.groupId && it.g.id !== f.groupId) return false;
      if (f.category && (it.type !== 'expense' || it.e.category !== f.category)) return false;
      if (q) {
        var hay = it.type === 'expense'
          ? it.e.title + ' ' + (it.e.description || '') + ' ' + it.e.category + ' ' + nameOf(it.g, it.e.paidBy)
          : 'settlement ' + (it.t.note || '') + ' ' + nameOf(it.g, it.t.from) + ' ' + nameOf(it.g, it.t.to);
        if ((hay + ' ' + it.g.name).toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });
    if (!list.length) return emptyState('🔍', 'Nothing found', 'No transactions match your search or filters.', '<button type="button" class="btn ghost sm" data-action="clear-filters" data-scope="af">Clear filters</button>', true);
    list = sortTx(list, f.sort);
    return '<p class="result-count">' + plural(list.length, 'transaction') + '</p><div class="card" style="padding:8px 12px"><div class="list">' + list.map(function (it) { return txRow(it, true); }).join('') + '</div></div>';
  }
  function viewActivity() {
    var f = ui.af;
    var head = '<div class="page-head"><div><h1>Activity</h1><p class="muted">Every expense and settlement across all groups.</p></div></div>';
    if (!allTransactions().length) return head + activityListHtml();
    return head + '<div class="toolbar"><div class="search grow">' + icon('search') + '<input type="search" data-filter="af:q" placeholder="Search transactions" value="' + esc(f.q) + '" aria-label="Search transactions"></div>' +
      '<select data-filter="af:groupId" aria-label="Filter by group"><option value="">All groups</option>' + selectOptions(state.groups, f.groupId, function (g) { return g.id; }, function (g) { return g.name; }) + '</select>' +
      categorySelect('af', f.category) + sortSelect('af', f.sort) + '</div><div id="activity-list">' + activityListHtml() + '</div>';
  }

  /* ----- Settings ----- */
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function viewSettings() {
    return '<div class="page-head"><div><h1>Settings</h1><p class="muted">Preferences are saved in this browser.</p></div></div>' +
      '<section class="card"><div class="card-head"><h3>Profile</h3></div>' +
      '<form data-form="profile" novalidate><div class="field"><label for="p-name">Your name</label><input id="p-name" name="userName" type="text" maxlength="30" value="' + esc(state.prefs.userName) + '" autocomplete="off">' +
      '<small class="hint">Used for the member marked “me” in each group, so the dashboard knows which balances are yours.</small><p class="field-error" data-err="userName"></p></div>' +
      '<button type="submit" class="btn primary">Save name</button></form></section>' +
      '<section class="card"><div class="card-head"><h3>Appearance</h3></div><div class="setting-row"><div><strong>Dark mode</strong><p>Easier on the eyes at night.</p></div>' +
      '<label class="switch"><input type="checkbox" data-action="toggle-theme-switch" ' + (isDark() ? 'checked' : '') + ' aria-label="Dark mode"><span></span></label></div></section>' +
      '<section class="card"><div class="card-head"><h3>Data</h3></div>' +
      '<div class="setting-row"><div><strong>Load sample data</strong><p>Adds a demo “Goa Trip” group so you can explore every feature.</p></div><button type="button" class="btn ghost" data-action="load-demo">Add sample group</button></div>' +
      '<div class="setting-row"><div><strong>Clear all data</strong><p>Permanently deletes every group, expense, settlement and preference from this browser.</p></div><button type="button" class="btn danger" data-action="clear-data">' + icon('trash') + 'Clear all data</button></div></section>';
  }

  function notFound() {
    return emptyState('🧭', 'Page not found', 'That page or group does not exist (it may have been deleted).', '<a class="btn primary" href="#/dashboard">Go to dashboard</a>');
  }

  /* ------------------------------------------------------------------ */
  /* 8. Forms & modals                                                   */
  /* ------------------------------------------------------------------ */
  function showErrors(form, errors) {
    $$('[data-err]', form).forEach(function (el) { el.textContent = ''; });
    var firstEl = null;
    Object.keys(errors).forEach(function (k) {
      var el = $('[data-err="' + k + '"]', form);
      if (el) { el.textContent = errors[k]; if (!firstEl) firstEl = el; }
    });
    if (firstEl) {
      var key = Object.keys(errors)[0];
      var input = form.elements[key] || (key.indexOf('split-') === 0 ? form.elements['ex-' + key.slice(6)] : null);
      if (input && input.focus && !input.disabled && input.type !== 'hidden') input.focus();
      else firstEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }
  function val(form, name) { var el = form.elements[name]; return el ? String(el.value) : ''; }

  /* ----- Group form ----- */
  function memberRowHtml(m, locked, checked) {
    var key = uid();
    return '<div class="member-row" data-key="' + key + '" data-mid="' + (m && m.id ? m.id : '') + '">' +
      '<label class="me-radio" title="Mark which member is you"><input type="radio" name="me" value="' + key + '"' + (checked ? ' checked' : '') + '><span>This is me</span></label>' +
      '<input type="text" name="mname" maxlength="30" placeholder="Member name" autocomplete="off" aria-label="Member name" value="' + esc(m ? m.name : '') + '">' +
      '<button type="button" class="icon-btn danger" data-action="remove-member-row"' + (locked ? ' disabled title="Has expenses or settlements – cannot be removed"' : ' title="Remove member"') + ' aria-label="Remove member">' + icon('trash') + '</button></div>';
  }

  function openGroupForm(groupId) {
    var g = groupId ? getGroup(groupId) : null;
    var rows;
    if (g) {
      rows = g.members.map(function (m) { return memberRowHtml(m, Calc.memberHasActivity(g, m.id), m.isMe); }).join('');
    } else {
      rows = memberRowHtml({ name: state.prefs.userName }, false, true) + memberRowHtml(null, false, false) + memberRowHtml(null, false, false);
    }
    var cat = g ? g.category : 'Trip';
    var body = '<form data-form="group" data-id="' + (g ? g.id : '') + '" novalidate>' +
      '<div class="field"><label for="g-name">Group name</label><input id="g-name" name="name" type="text" maxlength="40" placeholder="e.g. Goa Trip 2026" value="' + esc(g ? g.name : '') + '" autocomplete="off" autofocus><p class="field-error" data-err="name"></p></div>' +
      '<fieldset class="field"><legend>Category</legend><div class="chips">' + GROUP_CATEGORIES.map(function (c) {
        return '<label><input type="radio" name="category" value="' + c.id + '"' + (c.id === cat ? ' checked' : '') + '><span>' + c.icon + ' ' + c.id + '</span></label>';
      }).join('') + '</div></fieldset>' +
      '<fieldset class="field"><legend>Members <small class="muted">(at least 2)</small></legend><div id="member-rows">' + rows + '</div>' +
      '<p class="field-error" data-err="members"></p>' +
      '<div><button type="button" class="btn ghost sm" data-action="add-member-row">' + icon('plus') + 'Add member</button></div></fieldset>' +
      '<div class="form-actions"><button type="button" class="btn ghost" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">' + (g ? 'Save changes' : 'Create group') + '</button></div></form>';
    openModal(g ? 'Edit group' : 'New group', body);
  }

  /* ----- Expense form ----- */
  function openExpenseForm(groupId, expenseId) {
    var g = getGroup(groupId);
    if (!g) return;
    if (g.members.length < 1) { toast('Add members to this group first.', 'error'); return; }
    var exp = expenseId ? g.expenses.filter(function (e) { return e.id === expenseId; })[0] : null;
    var method = exp ? exp.method : 'equal';
    var included = {};
    (exp ? Object.keys(exp.splits) : g.members.map(function (m) { return m.id; })).forEach(function (id) { included[id] = true; });
    var payer = exp ? exp.paidBy : (meOf(g) || g.members[0]).id;

    var rows = g.members.map(function (m) {
      var inc = !!included[m.id];
      var ex = exp && exp.method === 'exact' && inc ? Money.toInput(exp.splits[m.id]) : '';
      var pc = exp && exp.method === 'percent' && exp.percents && inc ? Money.bpToInput(exp.percents[m.id] || 0) : '';
      return '<div class="split-row"><label class="check"><input type="checkbox" name="inc" value="' + m.id + '"' + (inc ? ' checked' : '') + '>' + avatar(m.name) + '<span>' + esc(m.name) + (m.isMe ? ' <em>(you)</em>' : '') + '</span></label>' +
        '<span><span class="split-preview" data-preview="' + m.id + '"></span>' +
        '<span class="split-field ex"><span class="prefix">₹</span><input type="text" name="ex-' + m.id + '" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Amount for ' + esc(m.name) + '" value="' + ex + '"></span>' +
        '<span class="split-field pc"><input type="text" name="pc-' + m.id + '" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Percentage for ' + esc(m.name) + '" value="' + pc + '"><span class="suffix">%</span></span></span>' +
        '<p class="field-error" data-err="split-' + m.id + '"></p></div>';
    }).join('');

    var body = '<form data-form="expense" data-group="' + g.id + '" data-id="' + (exp ? exp.id : '') + '" novalidate>' +
      '<div class="field"><label for="x-title">Title</label><input id="x-title" name="title" type="text" maxlength="60" placeholder="e.g. Dinner at the beach shack" value="' + esc(exp ? exp.title : '') + '" autocomplete="off" autofocus><p class="field-error" data-err="title"></p></div>' +
      '<div class="grid-2"><div class="field"><label for="x-amount">Total amount</label><div class="input-prefix"><span>₹</span><input id="x-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" value="' + (exp ? Money.toInput(exp.amount) : '') + '"></div><p class="field-error" data-err="amount"></p></div>' +
      '<div class="field"><label for="x-date">Date</label><input id="x-date" name="date" type="date" value="' + (exp ? exp.date : todayStr()) + '"><p class="field-error" data-err="date"></p></div></div>' +
      '<div class="grid-2"><div class="field"><label for="x-paid">Paid by</label><select id="x-paid" name="paidBy">' + selectOptions(g.members, payer, function (m) { return m.id; }, function (m) { return m.name + (m.isMe ? ' (you)' : ''); }) + '</select><p class="field-error" data-err="paidBy"></p></div>' +
      '<div class="field"><label for="x-cat">Category</label><select id="x-cat" name="category">' + selectOptions(EXPENSE_CATEGORIES, exp ? exp.category : 'Food', function (c) { return c.id; }, function (c) { return c.icon + ' ' + c.id; }) + '</select></div></div>' +
      '<div class="field"><label for="x-desc">Description <small class="muted">(optional)</small></label><textarea id="x-desc" name="description" maxlength="200" rows="2" placeholder="Add a note">' + esc(exp ? exp.description || '' : '') + '</textarea></div>' +
      '<fieldset class="field"><legend>How should it be split?</legend><div class="seg" role="radiogroup">' +
      ['equal', 'exact', 'percent'].map(function (k) {
        return '<label><input type="radio" name="method" value="' + k + '"' + (k === method ? ' checked' : '') + '><span>' + { equal: 'Equally', exact: 'Exact ₹', percent: 'Percent %' }[k] + '</span></label>';
      }).join('') + '</div>' +
      '<div class="split" data-method="' + method + '"><div class="split-tools"><small class="muted">Split between</small><span><button type="button" class="link" data-action="split-all">All</button> · <button type="button" class="link" data-action="split-none">None</button></span></div>' + rows + '</div>' +
      '<div id="split-summary" aria-live="polite"></div><p class="field-error" data-err="split"></p></fieldset>' +
      '<div class="form-actions"><button type="button" class="btn ghost" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">' + (exp ? 'Save changes' : 'Add expense') + '</button></div></form>';
    openModal(exp ? 'Edit expense' : 'Add expense', body, { wide: true });
    updateSplitUI($('#modal form'));
  }

  function updateSplitUI(form) {
    if (!form) return;
    var method = val(form, 'method');
    $('.split', form).dataset.method = method;
    var total = Money.parse(val(form, 'amount'));
    var boxes = $$('input[name=inc]', form);
    var active = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
    boxes.forEach(function (b) {
      b.closest('.split-row').classList.toggle('off', !b.checked);
      ['ex-', 'pc-'].forEach(function (p) { var i = form.elements[p + b.value]; if (i) i.disabled = !b.checked; });
    });
    var previews = {}, text = '', cls = '', i, sum = 0;
    if (!active.length) { text = 'Select at least one person.'; cls = 'bad'; }
    else if (method === 'equal') {
      if (total) { previews = Calc.splitEqual(total, active); text = 'Split equally between ' + plural(active.length, 'person', 'people') + '.'; cls = 'ok'; }
      else text = 'Enter the total amount to see each share.';
    } else if (method === 'exact') {
      for (i = 0; i < active.length; i++) sum += Money.parse(val(form, 'ex-' + active[i])) || 0;
      if (total) {
        var rem = total - sum;
        text = 'Assigned ' + fmt(sum) + ' of ' + fmt(total) + ' · ' + (rem === 0 ? 'fully assigned ✓' : rem > 0 ? fmt(rem) + ' left' : fmt(-rem) + ' over');
        cls = rem === 0 ? 'ok' : 'bad';
      } else text = 'Assigned ' + fmt(sum) + ' · enter the total amount above.';
    } else {
      var bps = {}, allValid = true;
      active.forEach(function (id) {
        var b = Money.parsePercent(val(form, 'pc-' + id));
        if (b === null) { allValid = allValid && val(form, 'pc-' + id).trim() === ''; b = 0; }
        bps[id] = b; sum += b;
      });
      text = Money.bpToInput(sum) + '% of 100% assigned · ' + (sum === 10000 ? 'looks good ✓' : sum < 10000 ? Money.bpToInput(10000 - sum) + '% left' : Money.bpToInput(sum - 10000) + '% over');
      cls = sum === 10000 ? 'ok' : 'bad';
      if (sum === 10000 && total && allValid) previews = Calc.splitByBasisPoints(total, bps);
    }
    boxes.forEach(function (b) {
      var p = $('[data-preview="' + b.value + '"]', form);
      p.textContent = b.checked && previews[b.value] != null ? fmt(previews[b.value]) : '';
    });
    var s = $('#split-summary', form);
    s.textContent = text; s.className = cls;
  }

  function autofillSplitInputs(form) {
    var method = val(form, 'method');
    var active = $$('input[name=inc]:checked', form).map(function (b) { return b.value; });
    if (!active.length) return;
    if (method === 'exact') {
      var total = Money.parse(val(form, 'amount'));
      var blank = active.every(function (id) { return val(form, 'ex-' + id).trim() === ''; });
      if (blank && total) { var sp = Calc.splitEqual(total, active); active.forEach(function (id) { form.elements['ex-' + id].value = Money.toInput(sp[id]); }); }
    } else if (method === 'percent') {
      var blankP = active.every(function (id) { return val(form, 'pc-' + id).trim() === ''; });
      if (blankP) { var pp = Calc.splitEqual(10000, active); active.forEach(function (id) { form.elements['pc-' + id].value = Money.bpToInput(pp[id]); }); }
    }
  }

  /* ----- Settlement form ----- */
  function openSettlementForm(groupId, pre) {
    var g = getGroup(groupId);
    if (!g) return;
    if (g.members.length < 2) { toast('A group needs at least two members.', 'error'); return; }
    pre = pre || {};
    var from = pre.from, to = pre.to, amount = pre.amount;
    if (!from || !to) {
      var plan = Calc.settlementPlan(g);
      if (plan.length) { from = plan[0].from; to = plan[0].to; amount = plan[0].amount; }
      else { from = g.members[0].id; to = g.members[1].id; amount = 0; }
    }
    var opts = function (sel) { return selectOptions(g.members, sel, function (m) { return m.id; }, function (m) { return m.name + (m.isMe ? ' (you)' : ''); }); };
    var body = '<form data-form="settlement" data-group="' + g.id + '" novalidate>' +
      '<div class="grid-2"><div class="field"><label for="s-from">Who paid?</label><select id="s-from" name="from">' + opts(from) + '</select></div>' +
      '<div class="field"><label for="s-to">Who received it?</label><select id="s-to" name="to">' + opts(to) + '</select></div></div>' +
      '<p class="field-error" data-err="pair"></p>' +
      '<div class="grid-2"><div class="field"><label for="s-amount">Amount</label><div class="input-prefix"><span>₹</span><input id="s-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" value="' + (amount ? Money.toInput(amount) : '') + '" autofocus></div><p class="field-error" data-err="amount"></p></div>' +
      '<div class="field"><label for="s-date">Date</label><input id="s-date" name="date" type="date" value="' + todayStr() + '"><p class="field-error" data-err="date"></p></div></div>' +
      '<p class="note" id="settle-hint" style="margin:-6px 0 14px"></p>' +
      '<div class="field"><label for="s-note">Note <small class="muted">(optional)</small></label><input id="s-note" name="note" type="text" maxlength="80" placeholder="e.g. UPI transfer" autocomplete="off"></div>' +
      '<div class="form-actions"><button type="button" class="btn ghost" data-action="close-modal">Cancel</button><button type="submit" class="btn primary">Record settlement</button></div></form>';
    openModal('Record settlement', body);
    updateSettleHint($('#modal form'));
  }
  function updateSettleHint(form) {
    var g = getGroup(form.dataset.group), hint = $('#settle-hint', form);
    var from = val(form, 'from'), to = val(form, 'to');
    if (from === to) { hint.innerHTML = 'Choose two different members.'; return; }
    var max = Calc.maxSettlement(g, from, to);
    hint.innerHTML = max > 0
      ? esc(nameOf(g, from)) + ' can pay ' + esc(nameOf(g, to)) + ' up to <strong>' + fmt(max) + '</strong>. <button type="button" class="link" data-action="fill-max" data-max="' + Money.toInput(max) + '">Use full amount</button>'
      : esc(nameOf(g, from)) + ' does not owe ' + esc(nameOf(g, to)) + ' anything right now.';
  }

  /* ----- Expense detail ----- */
  function openExpenseDetail(groupId, id) {
    var g = getGroup(groupId);
    var e = g && g.expenses.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    var ids = Object.keys(e.splits);
    var showPct = e.method === 'percent' && e.percents;
    var rows = ids.map(function (mid) {
      return '<tr><td>' + esc(whoLabel(g, mid)) + '</td>' + (showPct ? '<td>' + Money.bpToInput(e.percents[mid] || 0) + '%</td>' : '') + '<td>' + fmt(e.splits[mid]) + '</td></tr>';
    }).join('');
    var body = '<div class="muted small">' + catIcon(e.category) + ' ' + esc(e.category) + '</div><div class="detail-amount">' + fmt(e.amount) + '</div><h3 style="margin-top:2px">' + esc(e.title) + '</h3>' +
      '<dl class="kv"><dt>Paid by</dt><dd>' + esc(whoLabel(g, e.paidBy)) + '</dd><dt>Date</dt><dd>' + fmtDate(e.date) + '</dd><dt>Group</dt><dd>' + esc(g.name) + '</dd><dt>Split</dt><dd>' + METHOD_LABEL[e.method] + ' · ' + plural(ids.length, 'person', 'people') + '</dd>' +
      (e.description ? '<dt>Note</dt><dd>' + esc(e.description) + '</dd>' : '') + '</dl>' +
      '<table class="split-table"><thead><tr><th>Person</th>' + (showPct ? '<th>Percent</th>' : '') + '<th>Share</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<div class="form-actions" style="margin-top:20px"><button type="button" class="btn danger-ghost" data-action="delete-expense" data-group="' + g.id + '" data-id="' + e.id + '">' + icon('trash') + 'Delete</button>' +
      '<button type="button" class="btn primary" data-action="edit-expense" data-group="' + g.id + '" data-id="' + e.id + '">' + icon('edit') + 'Edit</button></div>';
    openModal('Expense details', body);
  }

  /* ----- Member detail ----- */
  function openMemberDetail(groupId, id) {
    var g = getGroup(groupId), m = g && memberOf(g, id);
    if (!m) return;
    var s = Calc.memberStats(g)[id];
    var items = [];
    g.expenses.forEach(function (e) {
      var share = e.splits[id] || 0, paid = e.paidBy === id ? e.amount : 0;
      if (share || paid || Object.prototype.hasOwnProperty.call(e.splits, id)) items.push({ kind: 'e', e: e, date: e.date, createdAt: e.createdAt, share: share, paid: paid });
    });
    g.settlements.forEach(function (t) { if (t.from === id || t.to === id) items.push({ kind: 's', t: t, date: t.date, createdAt: t.createdAt }); });
    items.sort(function (a, b) { return cmpDate(b, a); });
    var hist = items.length ? items.map(function (it) {
      if (it.kind === 'e') {
        var eff = it.paid - it.share;
        return '<div class="tx static"><span class="tx-icon">' + catIcon(it.e.category) + '</span><span class="tx-main"><strong>' + esc(it.e.title) + '</strong><small>' + fmtDate(it.e.date) + ' · paid ' + fmt(it.paid) + ' · share ' + fmt(it.share) + '</small></span>' +
          '<span class="tx-side"><strong class="' + (eff > 0 ? 'get' : eff < 0 ? 'owe' : '') + '">' + (eff > 0 ? '+' : eff < 0 ? '−' : '') + fmt(Math.abs(eff)) + '</strong></span></div>';
      }
      var sent = it.t.from === id;
      return '<div class="tx static"><span class="tx-icon">🤝</span><span class="tx-main"><strong>' + (sent ? 'Paid ' + esc(whoLabel(g, it.t.to)) : 'Received from ' + esc(whoLabel(g, it.t.from))) + '</strong><small>Settlement · ' + fmtDate(it.t.date) + '</small></span>' +
        '<span class="tx-side"><strong class="' + (sent ? 'get' : 'owe') + '">' + (sent ? '+' : '−') + fmt(it.t.amount) + '</strong></span></div>';
    }).join('') : '<p class="muted">No activity yet.</p>';
    var body = '<div style="display:flex;gap:12px;align-items:center;margin-bottom:16px">' + avatar(m.name, 'lg') + '<div><h3>' + esc(m.name) + (m.isMe ? ' <em>(you)</em>' : '') + '</h3>' + balanceChip(s.net, ['gets back', 'owes']) + '</div></div>' +
      '<div class="mini-stats"><div class="mini"><small>Total paid</small><strong>' + fmt(s.paid) + '</strong></div><div class="mini"><small>Total share</small><strong>' + fmt(s.share) + '</strong></div>' +
      '<div class="mini ' + (s.net > 0 ? 'get' : s.net < 0 ? 'owe' : '') + '"><small>Net balance</small><strong>' + (s.net > 0 ? '+' : s.net < 0 ? '−' : '') + fmt(Math.abs(s.net)) + '</strong></div>' +
      '<div class="mini owe"><small>Amount owed</small><strong>' + fmt(s.owes) + '</strong></div><div class="mini get"><small>To receive</small><strong>' + fmt(s.receives) + '</strong></div>' +
      '<div class="mini"><small>Settled so far</small><strong>' + fmt(s.sent) + ' out · ' + fmt(s.received) + ' in</strong></div></div>' +
      '<div class="section-title" style="margin-top:4px">History <span class="muted" style="text-transform:none;letter-spacing:0">(effect on balance)</span></div><div class="list">' + hist + '</div>';
    openModal('Member details', body, { wide: true });
  }

  /* ----- Pick a group (for the global “Add expense” button) ----- */
  function chooseGroup(then) {
    if (!state.groups.length) { toast('Create a group first, then add expenses to it.', 'error'); openGroupForm(); return; }
    if (state.groups.length === 1) { then(state.groups[0].id); return; }
    var current = (location.hash.match(/^#\/group\/([^/]+)/) || [])[1];
    if (current && getGroup(current)) { then(current); return; }
    var body = '<p class="muted" style="margin-bottom:12px">Which group is this expense for?</p><div class="list">' + state.groups.map(function (g) {
      return '<button type="button" class="tx" data-action="pick-group" data-id="' + g.id + '"><span class="tx-icon">' + groupIcon(g.category) + '</span><span class="tx-main"><strong>' + esc(g.name) + '</strong><small>' + plural(g.members.length, 'member') + '</small></span>' + icon('arrow') + '</button>';
    }).join('') + '</div>';
    chooseGroup.cb = then;
    openModal('Choose a group', body);
  }

  /* ------------------------------------------------------------------ */
  /* 9. Actions & form submit handlers                                   */
  /* ------------------------------------------------------------------ */
  function submitGroup(form) {
    var id = form.dataset.id, g = id ? getGroup(id) : null, errs = {};
    var name = val(form, 'name').trim();
    if (!name) errs.name = 'Give your group a name.';
    else if (name.length > 40) errs.name = 'Keep the name under 40 characters.';
    var category = val(form, 'category') || 'Other';

    var rows = $$('.member-row', form).map(function (r) {
      return { id: r.dataset.mid || null, name: $('[name=mname]', r).value.trim().replace(/\s+/g, ' '), isMe: $('input[type=radio]', r).checked };
    });
    var hadMe = rows.some(function (r) { return r.isMe; });
    rows = rows.filter(function (r) { return r.id || r.name; }); // ignore blank new rows
    if (rows.length && !rows.some(function (r) { return r.isMe; })) rows[0].isMe = true;
    if (hadMe === false && rows.length) rows[0].isMe = true;

    if (rows.some(function (r) { return !r.name; })) errs.members = 'Every member needs a name.';
    else if (rows.length < 2) errs.members = 'Add at least two members to split expenses.';
    else {
      var seen = {};
      for (var i = 0; i < rows.length; i++) {
        var k = rows[i].name.toLowerCase();
        if (seen[k]) { errs.members = 'Two members are called "' + rows[i].name + '". Use different names.'; break; }
        seen[k] = true;
      }
    }
    if (g && !errs.members) {
      var keep = {};
      rows.forEach(function (r) { if (r.id) keep[r.id] = true; });
      var blocked = g.members.filter(function (m) { return !keep[m.id] && Calc.memberHasActivity(g, m.id); })[0];
      if (blocked) errs.members = blocked.name + ' has expenses or settlements and cannot be removed.';
    }
    if (Object.keys(errs).length) { showErrors(form, errs); return; }

    var members = rows.map(function (r) {
      var existing = g && r.id ? memberOf(g, r.id) : null;
      return { id: existing ? existing.id : uid(), name: r.name, isMe: r.isMe };
    });
    if (g) {
      g.name = name; g.category = category; g.members = members;
      toast('Group updated');
    } else {
      var ng = { id: uid(), name: name, category: category, members: members, expenses: [], settlements: [], createdAt: Date.now() };
      state.groups.push(ng);
      toast('Group created');
      save(); closeModal(); location.hash = '#/group/' + ng.id; render(); return;
    }
    save(); closeModal(); render();
  }

  function submitExpense(form) {
    var g = getGroup(form.dataset.group), errs = {};
    if (!g) return;
    var title = val(form, 'title').trim();
    if (!title) errs.title = 'Enter what the expense was for.';
    else if (title.length > 60) errs.title = 'Keep the title under 60 characters.';
    var amount = Money.parse(val(form, 'amount'));
    if (amount === null || amount <= 0) errs.amount = 'Enter an amount greater than ₹0 (up to 2 decimal places).';
    else if (amount > MAX_AMOUNT) errs.amount = 'That amount is too large (max ' + fmt(MAX_AMOUNT) + ').';
    var date = val(form, 'date');
    if (!isValidDate(date)) errs.date = 'Choose a valid date.';
    var paidBy = val(form, 'paidBy');
    if (!memberOf(g, paidBy)) errs.paidBy = 'Choose who paid.';
    var method = val(form, 'method') || 'equal';
    var participants = $$('input[name=inc]:checked', form).map(function (b) { return b.value; });

    var input = { participants: participants, exact: {}, percents: {} };
    participants.forEach(function (id) {
      if (method === 'exact') {
        var raw = val(form, 'ex-' + id).trim();
        var v = raw === '' ? 0 : Money.parse(raw);
        if (v === null) errs['split-' + id] = 'Enter a valid amount (e.g. 250 or 250.50).';
        input.exact[id] = v;
      } else if (method === 'percent') {
        var rp = val(form, 'pc-' + id).trim();
        var b = rp === '' ? 0 : Money.parsePercent(rp);
        if (b === null) errs['split-' + id] = 'Enter a percentage between 0 and 100.';
        input.percents[id] = b;
      }
    });
    if (!errs.amount && !Object.keys(errs).some(function (k) { return k.indexOf('split-') === 0; })) {
      var res = Calc.buildSplits(method, amount, input);
      if (!res.ok) errs.split = res.error; else input.result = res;
    } else if (!participants.length) errs.split = 'Select at least one person to split with.';
    if (Object.keys(errs).length) { showErrors(form, errs); return; }

    var id = form.dataset.id, now = Date.now();
    var data = {
      title: title, amount: amount, paidBy: paidBy, date: date, category: val(form, 'category'),
      description: val(form, 'description').trim(), method: method, splits: input.result.splits
    };
    if (method === 'percent') data.percents = input.result.percents;
    if (id) {
      var e = g.expenses.filter(function (x) { return x.id === id; })[0];
      if (!e) return;
      delete e.percents;
      Object.assign(e, data, { updatedAt: now });
      toast('Expense updated');
    } else {
      g.expenses.push(Object.assign({ id: uid(), createdAt: now }, data));
      toast('Expense added – balances updated');
    }
    save(); closeModal(); render();
  }

  function submitSettlement(form) {
    var g = getGroup(form.dataset.group), errs = {};
    if (!g) return;
    var from = val(form, 'from'), to = val(form, 'to');
    var amount = Money.parse(val(form, 'amount'));
    var date = val(form, 'date');
    if (from === to) errs.pair = 'The payer and receiver must be different people.';
    if (amount === null || amount <= 0) errs.amount = 'Enter an amount greater than ₹0 (up to 2 decimal places).';
    if (!isValidDate(date)) errs.date = 'Choose a valid date.';
    if (!errs.pair && !errs.amount) {
      var max = Calc.maxSettlement(g, from, to);
      if (max === 0) errs.amount = nameOf(g, from) + ' does not owe ' + nameOf(g, to) + ' anything right now.';
      else if (amount > max) errs.amount = nameOf(g, from) + ' only owes ' + nameOf(g, to) + ' ' + fmt(max) + ' – you cannot record ' + fmt(amount) + '.';
    }
    if (Object.keys(errs).length) { showErrors(form, errs); return; }
    g.settlements.push({ id: uid(), from: from, to: to, amount: amount, date: date, note: val(form, 'note').trim(), createdAt: Date.now() });
    save(); closeModal(); render();
    toast(fmt(amount) + ' recorded: ' + nameOf(g, from) + ' → ' + nameOf(g, to));
  }

  function submitProfile(form) {
    var name = val(form, 'userName').trim().replace(/\s+/g, ' ');
    if (!name) { showErrors(form, { userName: 'Please enter a name.' }); return; }
    var clash = state.groups.filter(function (g) {
      return g.members.some(function (m) { return !m.isMe && m.name.toLowerCase() === name.toLowerCase(); });
    })[0];
    if (clash) { showErrors(form, { userName: 'Someone in "' + clash.name + '" already has that name.' }); return; }
    state.prefs.userName = name;
    state.groups.forEach(function (g) { g.members.forEach(function (m) { if (m.isMe) m.name = name; }); });
    save(); render(); toast('Name saved');
  }

  function deleteGroup(id) {
    var g = getGroup(id);
    if (!g) return;
    confirmDialog({ title: 'Delete "' + g.name + '"?', message: 'This permanently removes the group with its ' + plural(g.expenses.length, 'expense') + ' and ' + plural(g.settlements.length, 'settlement') + '. This cannot be undone.', confirmText: 'Delete group', danger: true }).then(function (ok) {
      if (!ok) return;
      state.groups = state.groups.filter(function (x) { return x.id !== id; });
      save(); toast('Group deleted');
      if (location.hash.indexOf('#/group/') === 0) location.hash = '#/groups'; else render();
    });
  }
  function deleteExpense(gid, id) {
    var g = getGroup(gid), e = g && g.expenses.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    confirmDialog({ title: 'Delete this expense?', message: '"' + e.title + '" (' + fmt(e.amount) + ') will be removed and everyone\'s balances will be recalculated.', confirmText: 'Delete expense', danger: true }).then(function (ok) {
      if (!ok) return;
      g.expenses = g.expenses.filter(function (x) { return x.id !== id; });
      save(); closeModal(); render(); toast('Expense deleted');
    });
  }
  function deleteSettlement(gid, id) {
    var g = getGroup(gid), t = g && g.settlements.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    confirmDialog({ title: 'Delete this settlement?', message: fmt(t.amount) + ' from ' + nameOf(g, t.from) + ' to ' + nameOf(g, t.to) + ' will be removed and the balance will be owed again.', confirmText: 'Delete settlement', danger: true }).then(function (ok) {
      if (!ok) return;
      g.settlements = g.settlements.filter(function (x) { return x.id !== id; });
      save(); render(); toast('Settlement deleted');
    });
  }
  function clearAllData() {
    confirmDialog({ title: 'Clear all data?', message: 'Every group, expense, settlement and preference stored in this browser will be permanently deleted.', confirmText: 'Yes, delete everything', danger: true }).then(function (ok) {
      if (!ok) return;
      try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
      state = defaultState();
      ui.groupQuery = ''; resetGroupFilters(); ui.gfGroupId = null; ui.af = { q: '', groupId: '', category: '', sort: 'date-desc' };
      applyTheme(); closeModal();
      if (location.hash !== '#/dashboard') location.hash = '#/dashboard'; else render();
      toast('All data cleared');
    });
  }

  function loadDemo() {
    var me = state.prefs.userName;
    var names = [me, me === 'Rahul' ? 'Rohan' : 'Rahul', me === 'Aman' ? 'Arjun' : 'Aman'];
    var members = names.map(function (n, i) { return { id: uid(), name: n, isMe: i === 0 }; });
    var A = members[0].id, B = members[1].id, C = members[2].id, all = [A, B, C], now = Date.now();
    var g = { id: uid(), name: 'Goa Trip (demo)', category: 'Trip', members: members, expenses: [], settlements: [], createdAt: now };
    function add(title, amt, paidBy, date, cat, method, input, desc) {
      var total = Money.parse(amt), r = Calc.buildSplits(method, total, input);
      g.expenses.push({ id: uid(), title: title, amount: total, paidBy: paidBy, date: date, category: cat, description: desc || '', method: method, splits: r.splits, percents: r.percents, createdAt: now + g.expenses.length });
    }
    add('Dinner at the beach shack', '900', A, daysAgoStr(6), 'Food', 'equal', { participants: all }, 'Seafood platter and drinks');
    add('Beach villa (2 nights)', '6000', B, daysAgoStr(5), 'Rent', 'exact', { participants: all, exact: { [A]: 250000, [B]: 200000, [C]: 150000 } }, 'Bigger room for the person who booked');
    add('Airport cab', '1200', C, daysAgoStr(3), 'Travel', 'percent', { participants: all, percents: { [A]: 5000, [B]: 2500, [C]: 2500 } });
    add('Scooter rental', '1000.01', A, daysAgoStr(2), 'Travel', 'equal', { participants: [A, B] });
    g.settlements.push({ id: uid(), from: C, to: A, amount: 10000, date: daysAgoStr(1), note: 'Part payment via UPI', createdAt: now });
    state.groups.push(g);
    save(); closeModal(); location.hash = '#/group/' + g.id; render();
    toast('Sample group added');
  }

  function applyTheme() {
    var dark = typeof state.prefs.dark === 'boolean' ? state.prefs.dark : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var meta = $('meta[name=theme-color]'); if (meta) meta.setAttribute('content', dark ? '#0c1310' : '#16a34a');
  }
  function setDark(dark) { state.prefs.dark = dark; save(); applyTheme(); }

  /* ----- delegated click handling ----- */
  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-action]');
    if (!el || el.tagName === 'INPUT') return;
    var d = el.dataset, a = d.action;
    switch (a) {
      case 'close-modal': closeModal(); break;
      case 'toggle-theme': setDark(!isDark()); if (location.hash === '#/settings') render(); break;
      case 'new-group': closeModal(); openGroupForm(); break;
      case 'edit-group': openGroupForm(d.id); break;
      case 'delete-group': deleteGroup(d.id); break;
      case 'new-expense':
        if (d.group) openExpenseForm(d.group);
        else chooseGroup(function (gid) { openExpenseForm(gid); });
        break;
      case 'pick-group': var cb = chooseGroup.cb; if (cb) cb(d.id); break;
      case 'view-expense': openExpenseDetail(d.group, d.id); break;
      case 'edit-expense': openExpenseForm(d.group, d.id); break;
      case 'delete-expense': deleteExpense(d.group, d.id); break;
      case 'new-settlement':
        openSettlementForm(d.group, d.from ? { from: d.from, to: d.to, amount: parseInt(d.amount, 10) || 0 } : null);
        break;
      case 'delete-settlement': deleteSettlement(d.group, d.id); break;
      case 'view-member': openMemberDetail(d.group, d.id); break;
      case 'export-csv':
        var g = getGroup(d.group);
        if (!g) break;
        if (!g.expenses.length && !g.settlements.length) { toast('Nothing to export yet – add an expense first.', 'error'); break; }
        download('splitmate-' + slug(g.name) + '-' + todayStr() + '.csv', Csv.build(g));
        toast('CSV exported');
        break;
      case 'add-member-row':
        var wrap = $('#member-rows');
        if (wrap.children.length >= 20) { toast('A group can have up to 20 members.', 'error'); break; }
        wrap.insertAdjacentHTML('beforeend', memberRowHtml(null, false, false));
        wrap.lastElementChild.querySelector('input[name=mname]').focus();
        break;
      case 'remove-member-row':
        var row = el.closest('.member-row'), parent = row.parentNode;
        if (parent.children.length <= 2) { toast('A group needs at least two members.', 'error'); break; }
        var wasMe = $('input[type=radio]', row).checked;
        row.remove();
        if (wasMe) $('input[type=radio]', parent).checked = true;
        break;
      case 'split-all': case 'split-none':
        var form = el.closest('form');
        $$('input[name=inc]', form).forEach(function (b) { b.checked = a === 'split-all'; });
        autofillSplitInputs(form); updateSplitUI(form);
        break;
      case 'fill-max': el.closest('form').elements['amount'].value = d.max; break;
      case 'clear-filters':
        if (d.scope === 'gf') resetGroupFilters(); else ui.af = { q: '', groupId: '', category: '', sort: 'date-desc' };
        render();
        break;
      case 'clear-data': clearAllData(); break;
      case 'load-demo': loadDemo(); break;
    }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.action === 'toggle-theme-switch') { setDark(t.checked); return; }
    var form = t.closest && t.closest('form[data-form="expense"]');
    if (form) {
      if (t.name === 'method' || t.name === 'inc') autofillSplitInputs(form);
      updateSplitUI(form);
    }
    var sform = t.closest && t.closest('form[data-form="settlement"]');
    if (sform && (t.name === 'from' || t.name === 'to')) updateSettleHint(sform);
    handleFilter(t);
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    var form = t.closest && t.closest('form[data-form="expense"]');
    if (form && t.type !== 'radio' && t.type !== 'checkbox') updateSplitUI(form);
    handleFilter(t);
  });

  function handleFilter(t) {
    var f = t.dataset && t.dataset.filter;
    if (!f) return;
    var parts = f.split(':'), scope = parts[0], key = parts[1], v = t.value;
    if (scope === 'groups') {
      ui.groupQuery = v; $('#group-list').innerHTML = groupListHtml();
    } else if (scope === 'gf') {
      ui.gf[key] = v;
      var g = getGroup(ui.gfGroupId);
      if (g && $('#expense-list')) $('#expense-list').innerHTML = expenseListHtml(g);
    } else if (scope === 'af') {
      ui.af[key] = v;
      if ($('#activity-list')) $('#activity-list').innerHTML = activityListHtml();
    }
  }

  document.addEventListener('submit', function (ev) {
    var form = ev.target.closest('form[data-form]');
    if (!form) return;
    ev.preventDefault();
    switch (form.dataset.form) {
      case 'group': submitGroup(form); break;
      case 'expense': submitExpense(form); break;
      case 'settlement': submitSettlement(form); break;
      case 'profile': submitProfile(form); break;
    }
  });

  /* ------------------------------------------------------------------ */
  /* 10. Router & boot                                                   */
  /* ------------------------------------------------------------------ */
  var lastKey = null;

  function render() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    var page = parts[0] || 'dashboard', nav = page, html;
    if (page === 'dashboard') html = viewDashboard();
    else if (page === 'groups') html = viewGroups();
    else if (page === 'group') {
      var g = getGroup(parts[1]);
      nav = 'groups';
      html = g ? viewGroup(g, parts[2]) : notFound();
    } else if (page === 'activity') html = viewActivity();
    else if (page === 'settings') html = viewSettings();
    else html = notFound();
    $('#view').innerHTML = html;
    $$('[data-nav]').forEach(function (a) { a.classList.toggle('active', a.dataset.nav === nav); if (a.dataset.nav === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    var titles = { dashboard: 'Dashboard', groups: 'Groups', activity: 'Activity', settings: 'Settings' };
    var gg = page === 'group' ? getGroup(parts[1]) : null;
    document.title = (gg ? gg.name : titles[page] || 'Not found') + ' – SplitMate';
  }

  function onRoute() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    var key = parts.slice(0, 2).join('/');
    closeModal();
    render();
    if (key !== lastKey) window.scrollTo(0, 0);
    lastKey = key;
  }

  function init() {
    applyTheme();
    hydrateIcons(document);
    $('#modal').addEventListener('click', function (e) { if (e.target === e.currentTarget) closeModal(); });
    window.addEventListener('hashchange', onRoute);
    if (!location.hash) history.replaceState(null, '', '#/dashboard');
    onRoute();
  }
  init();
})();
