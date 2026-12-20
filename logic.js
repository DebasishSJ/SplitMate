/*
 * SplitMate – core logic (no DOM access, fully testable in Node).
 *
 * All money is stored as INTEGER PAISE (1 rupee = 100 paise) so there are
 * never any floating-point currency errors.
 *
 * Sign convention for a member's balance ("net"):
 *   net > 0  -> the member should RECEIVE money
 *   net < 0  -> the member OWES money
 *   net = paid - share + settlementsSent - settlementsReceived
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SplitMateLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_AMOUNT = 1000000000; // ₹1,00,00,000.00 (10 crore) in paise – keeps all maths in safe-integer range

  function uid() {
    return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ------------------------------------------------------------------ */
  /* Money                                                               */
  /* ------------------------------------------------------------------ */
  var Money = {
    /** Parse "1,250.50" / "₹900" into integer paise. Returns null if invalid. Max 2 decimals. */
    parse: function (input) {
      if (typeof input === 'number') {
        if (!isFinite(input)) return null;
        input = String(input);
      }
      var s = String(input == null ? '' : input).replace(/[₹,\s]/g, '');
      if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
      var parts = s.split('.');
      var rupees = parseInt(parts[0] || '0', 10);
      var paise = parseInt(((parts[1] || '') + '00').slice(0, 2), 10);
      return rupees * 100 + paise;
    },

    /** Parse a percentage like "33.33" into basis points (hundredths of a percent). 0..10000 or null. */
    parsePercent: function (input) {
      var s = String(input == null ? '' : input).replace(/[%\s]/g, '');
      var v = Money.parse(s);
      if (v === null || v > 10000) return null;
      return v;
    },

    /** Indian-style formatting: 12500000 -> "₹1,25,000.00" */
    format: function (paise, opts) {
      opts = opts || {};
      var neg = paise < 0;
      var abs = Math.abs(paise);
      var rupees = Math.floor(abs / 100);
      var p = abs % 100;
      var body = '₹' + groupIndian(String(rupees)) + '.' + String(p).padStart(2, '0');
      if (neg) return '-' + body;
      if (opts.sign && paise > 0) return '+' + body;
      return body;
    },

    /** Paise -> plain input string, e.g. 90050 -> "900.50" */
    toInput: function (paise) {
      return Math.floor(paise / 100) + '.' + String(paise % 100).padStart(2, '0');
    },

    /** Basis points -> input string, e.g. 3333 -> "33.33", 5000 -> "50" */
    bpToInput: function (bp) {
      var whole = Math.floor(bp / 100);
      var frac = bp % 100;
      if (!frac) return String(whole);
      return whole + '.' + String(frac).padStart(2, '0').replace(/0$/, '');
    }
  };

  function groupIndian(intStr) {
    var last3 = intStr.slice(-3);
    var rest = intStr.slice(0, -3);
    if (!rest) return last3;
    return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }

  /* ------------------------------------------------------------------ */
  /* Splitting                                                           */
  /* ------------------------------------------------------------------ */

  /** Equal split in paise. Remainder paise go one-each to the first participants, so the sum is always exact. */
  function splitEqual(total, ids) {
    var n = ids.length;
    var base = Math.floor(total / n);
    var rem = total - base * n;
    var out = {};
    ids.forEach(function (id, i) { out[id] = base + (i < rem ? 1 : 0); });
    return out;
  }

  /** Percentage split using the largest-remainder method. bps values must add up to 10000. */
  function splitByBasisPoints(total, bps) {
    var ids = Object.keys(bps);
    var out = {};
    var rems = [];
    var assigned = 0;
    ids.forEach(function (id, i) {
      var num = total * bps[id];
      var fl = Math.floor(num / 10000);
      out[id] = fl;
      assigned += fl;
      rems.push({ id: id, i: i, r: num - fl * 10000 });
    });
    var left = total - assigned;
    rems.sort(function (a, b) { return b.r - a.r || a.i - b.i; });
    for (var k = 0; left > 0 && k < rems.length; k++, left--) out[rems[k].id] += 1;
    return out;
  }

  /**
   * Validate + build the per-person shares for an expense.
   * input: { participants:[ids], exact:{id:paise}, percents:{id:basisPoints} }
   * returns { ok:true, splits, percents? } or { ok:false, error }
   */
  function buildSplits(method, total, input) {
    var ids = (input && input.participants) || [];
    if (!ids.length) return { ok: false, error: 'Select at least one person to split with.' };
    var sum = 0, i, id, v;

    if (method === 'equal') {
      return { ok: true, splits: splitEqual(total, ids) };
    }
    if (method === 'exact') {
      var splits = {};
      for (i = 0; i < ids.length; i++) {
        id = ids[i];
        v = input.exact ? input.exact[id] : null;
        if (!Number.isInteger(v) || v < 0) return { ok: false, error: 'Enter a valid amount for everyone you selected.' };
        splits[id] = v;
        sum += v;
      }
      if (sum !== total) {
        var diff = total - sum;
        return {
          ok: false,
          error: diff > 0
            ? 'Amounts add up to ' + Money.format(sum) + ' – ' + Money.format(diff) + ' short of the total ' + Money.format(total) + '.'
            : 'Amounts add up to ' + Money.format(sum) + ' – ' + Money.format(-diff) + ' more than the total ' + Money.format(total) + '.'
        };
      }
      return { ok: true, splits: splits };
    }
    if (method === 'percent') {
      var bps = {};
      for (i = 0; i < ids.length; i++) {
        id = ids[i];
        v = input.percents ? input.percents[id] : null;
        if (!Number.isInteger(v) || v < 0 || v > 10000) return { ok: false, error: 'Enter a valid percentage for everyone you selected.' };
        bps[id] = v;
        sum += v;
      }
      if (sum !== 10000) {
        return { ok: false, error: 'Percentages add up to ' + Money.bpToInput(sum) + '% – they must total exactly 100%.' };
      }
      return { ok: true, splits: splitByBasisPoints(total, bps), percents: bps };
    }
    return { ok: false, error: 'Unknown split method.' };
  }

  /* ------------------------------------------------------------------ */
  /* Balances                                                            */
  /* ------------------------------------------------------------------ */

  /** Per-member totals for one group. */
  function memberStats(group) {
    var s = {};
    group.members.forEach(function (m) {
      s[m.id] = { id: m.id, name: m.name, paid: 0, share: 0, sent: 0, received: 0, net: 0, owes: 0, receives: 0 };
    });
    (group.expenses || []).forEach(function (e) {
      if (s[e.paidBy]) s[e.paidBy].paid += e.amount;
      Object.keys(e.splits || {}).forEach(function (id) {
        if (s[id]) s[id].share += e.splits[id];
      });
    });
    (group.settlements || []).forEach(function (t) {
      if (s[t.from]) s[t.from].sent += t.amount;
      if (s[t.to]) s[t.to].received += t.amount;
    });
    Object.keys(s).forEach(function (id) {
      var x = s[id];
      x.net = x.paid - x.share + x.sent - x.received;
      x.owes = Math.max(-x.net, 0);
      x.receives = Math.max(x.net, 0);
    });
    return s;
  }

  function netsOf(stats) {
    var o = {};
    Object.keys(stats).forEach(function (id) { o[id] = stats[id].net; });
    return o;
  }

  /** Direct person-to-person debts (before simplification), netted per pair. */
  function pairDebts(group) {
    var d = {};
    function add(a, b, amt) {
      if (!d[a]) d[a] = {};
      d[a][b] = (d[a][b] || 0) + amt;
    }
    (group.expenses || []).forEach(function (e) {
      Object.keys(e.splits || {}).forEach(function (id) {
        if (id !== e.paidBy) add(id, e.paidBy, e.splits[id]);
      });
    });
    (group.settlements || []).forEach(function (t) { add(t.from, t.to, -t.amount); });

    var ids = group.members.map(function (m) { return m.id; });
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      for (var j = i + 1; j < ids.length; j++) {
        var a = ids[i], b = ids[j];
        var v = ((d[a] && d[a][b]) || 0) - ((d[b] && d[b][a]) || 0);
        if (v > 0) out.push({ from: a, to: b, amount: v });
        else if (v < 0) out.push({ from: b, to: a, amount: -v });
      }
    }
    return out.sort(function (x, y) { return y.amount - x.amount; });
  }

  function directDebt(group, from, to) {
    var list = pairDebts(group);
    for (var i = 0; i < list.length; i++) if (list[i].from === from && list[i].to === to) return list[i].amount;
    return 0;
  }

  /* ------------------------------------------------------------------ */
  /* Debt simplification                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * Minimum-transaction settlement plan.
   * Net balances split into the largest possible number of independent
   * zero-sum sub-groups (exact bitmask DP, up to 16 people with a non-zero
   * balance); each sub-group of k people then needs exactly k-1 payments.
   * Falls back to a greedy match for larger groups.
   * The plan always preserves every member's net balance.
   */
  function simplifyDebts(nets) {
    var ids = Object.keys(nets).filter(function (id) { return nets[id] !== 0; }).sort();
    var n = ids.length;
    if (n === 0) return [];
    var groups;
    if (n <= 16) groups = bestPartition(ids, nets);
    else groups = [ids];
    var result = [];
    groups.forEach(function (g) { settleGreedy(g, nets).forEach(function (t) { result.push(t); }); });
    return result.sort(function (a, b) { return b.amount - a.amount || (a.from < b.from ? -1 : 1); });
  }

  function bestPartition(ids, nets) {
    var n = ids.length;
    var size = 1 << n;
    var vals = ids.map(function (id) { return nets[id]; });
    var sum = new Float64Array(size);
    var dp = new Int16Array(size);
    var par = new Int8Array(size);
    for (var m = 1; m < size; m++) {
      var low = 31 - Math.clz32(m & -m);
      sum[m] = sum[m & (m - 1)] + vals[low];
      var best = -1, bi = -1;
      for (var i = 0; i < n; i++) {
        if ((m >> i) & 1) {
          var v = dp[m ^ (1 << i)];
          if (v > best) { best = v; bi = i; }
        }
      }
      dp[m] = best + (sum[m] === 0 ? 1 : 0);
      par[m] = bi;
    }
    var groups = [];
    var cur = size - 1, seg = [];
    while (cur) {
      var idx = par[cur];
      seg.push(ids[idx]);
      cur ^= (1 << idx);
      if (sum[cur] === 0) { groups.push(seg); seg = []; }
    }
    return groups;
  }

  function settleGreedy(ids, nets) {
    var debtors = [], creditors = [];
    ids.forEach(function (id) {
      if (nets[id] < 0) debtors.push({ id: id, amt: -nets[id] });
      else if (nets[id] > 0) creditors.push({ id: id, amt: nets[id] });
    });
    var byAmt = function (a, b) { return b.amt - a.amt || (a.id < b.id ? -1 : 1); };
    debtors.sort(byAmt);
    creditors.sort(byAmt);
    var out = [], i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      var t = Math.min(debtors[i].amt, creditors[j].amt);
      out.push({ from: debtors[i].id, to: creditors[j].id, amount: t });
      debtors[i].amt -= t;
      creditors[j].amt -= t;
      if (debtors[i].amt === 0) i++;
      if (creditors[j].amt === 0) j++;
    }
    return out;
  }

  function settlementPlan(group) {
    return simplifyDebts(netsOf(memberStats(group)));
  }

  /**
   * Largest settlement 'from -> to' that is valid right now: either their direct
   * outstanding debt, or what 'from' owes overall limited by what 'to' is owed overall
   * (which covers the simplified plan, where payers and receivers may not be directly linked).
   */
  function maxSettlement(group, from, to) {
    if (!from || !to || from === to) return 0;
    var stats = memberStats(group);
    if (!stats[from] || !stats[to]) return 0;
    var viaTotals = Math.min(stats[from].owes, stats[to].receives);
    return Math.max(directDebt(group, from, to), viaTotals);
  }

  function memberHasActivity(group, id) {
    var inExp = (group.expenses || []).some(function (e) {
      return e.paidBy === id || (e.splits && Object.prototype.hasOwnProperty.call(e.splits, id));
    });
    if (inExp) return true;
    return (group.settlements || []).some(function (t) { return t.from === id || t.to === id; });
  }

  /* ------------------------------------------------------------------ */
  /* CSV export                                                          */
  /* ------------------------------------------------------------------ */

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function buildCsv(group) {
    var nameOf = {};
    group.members.forEach(function (m) { nameOf[m.id] = m.name; });
    var header = ['Type', 'Date', 'Title', 'Category', 'Paid By', 'Paid To', 'Amount (INR)', 'Split Method', 'Description']
      .concat(group.members.map(function (m) { return 'Share: ' + m.name; }));
    var rows = [header];
    var byDate = function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || 0) - (b.createdAt || 0); };

    (group.expenses || []).slice().sort(byDate).forEach(function (e) {
      rows.push(['Expense', e.date, e.title, e.category, nameOf[e.paidBy] || '', '', Money.toInput(e.amount), e.method, e.description || '']
        .concat(group.members.map(function (m) {
          return Object.prototype.hasOwnProperty.call(e.splits, m.id) ? Money.toInput(e.splits[m.id]) : '';
        })));
    });
    (group.settlements || []).slice().sort(byDate).forEach(function (t) {
      rows.push(['Settlement', t.date, 'Settlement', '', nameOf[t.from] || '', nameOf[t.to] || '', Money.toInput(t.amount), '', t.note || '']
        .concat(group.members.map(function () { return ''; })));
    });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  return {
    MAX_AMOUNT: MAX_AMOUNT,
    uid: uid,
    Money: Money,
    Calc: {
      splitEqual: splitEqual,
      splitByBasisPoints: splitByBasisPoints,
      buildSplits: buildSplits,
      memberStats: memberStats,
      nets: netsOf,
      pairDebts: pairDebts,
      directDebt: directDebt,
      simplifyDebts: simplifyDebts,
      settlementPlan: settlementPlan,
      maxSettlement: maxSettlement,
      memberHasActivity: memberHasActivity
    },
    Csv: { build: buildCsv }
  };
});
