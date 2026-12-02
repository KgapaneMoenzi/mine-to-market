(function () {
  var D = null, ME = null;
  var app = document.getElementById('app');
  var page = document.body.getAttribute('data-page');
  var NAV = [['overview', 'Overview', 'overview.html'], ['reconciliation', 'Reconciliation', 'reconciliation.html'],
             ['trips', 'Trips and geofences', 'trips.html'], ['pipeline', 'Data pipeline', 'pipeline.html'],
             ['report', 'Daily report', 'report.html']];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n, d) { d = d == null ? 1 : d; return n == null ? '-' : Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pill(p) { return '<span class="pill ' + String(p).toLowerCase() + '">' + esc(p) + '</span>'; }
  function label(t) { return (D.anomaly_info[t] || {}).label || t; }
  function prio(t) { return (D.anomaly_info[t] || {}).priority || 'Low'; }
  function km(a, b, c, d) {
    var r = Math.PI / 180, dl = (c - a) * r, dn = (d - b) * r;
    var x = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dn / 2) * Math.sin(dn / 2);
    return 6371 * 2 * Math.asin(Math.sqrt(x));
  }
  var IC = {
    grid: '<svg viewBox="0 0 24 24"><rect x="4" y="12" width="4" height="8" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><rect x="16" y="9" width="4" height="11" rx="1"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M20 7H8.5a5 5 0 0 0-5 5M4 17h11.5a5 5 0 0 0 5-5"/><path d="m17 4 3 3-3 3M7 14l-3 3 3 3"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    db: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
    doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
    users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.2-5.3 6.5-5.3s5.9 1.8 6.5 5.3"/><circle cx="17" cy="9" r="2.7"/><path d="M17.5 14.3c2.2.2 3.6 1.7 4 4.2"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>',
    bell: '<svg viewBox="0 0 24 24"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/></svg>',
    truck: '<svg viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></svg>',
    scale: '<svg viewBox="0 0 24 24"><path d="M12 4v16M7 20h10M5 7h14"/><path d="m5 7-3 7a3.2 3.2 0 0 0 6 0L5 7zM19 7l-3 7a3.2 3.2 0 0 0 6 0l-3-7z"/></svg>',
    plant: '<svg viewBox="0 0 24 24"><path d="M3 20V9l6 3V9l6 3V5h3v15z"/><path d="M7 16h2M12 16h2M17 16h1"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>',
    donut: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>',
    trend: '<svg viewBox="0 0 24 24"><path d="M4 19V5M4 19h16"/><path d="m7 15 4-5 3 3 5-7"/></svg>'
  };
  var kpiN = 0;
  function sidebar() {
    function link(n, ic, lab, href) { return '<a href="' + href + '"' + (n === page ? ' class="active"' : '') + '>' + IC[ic] + lab + '</a>'; }
    var admin = ME.role === 'admin' ? '<div class="grp">Admin area</div>' + link('team', 'users', 'Team members', 'team.html') : '';
    var thru = D && D.meta ? D.meta.period_end : '';
    return '<aside><div class="brand"><div class="logo">M</div><div>Mine-to-Market</div></div>' +
      '<div class="site"><small>Mine</small>' + esc(ME.mine_name) + '</div>' +
      '<nav aria-label="Main">' + link('overview', 'grid', 'Overview', 'overview.html') +
      '<div class="grp">Operations</div>' + link('reconciliation', 'check', 'Reconciliation', 'reconciliation.html') +
      link('trips', 'pin', 'Trips and Geofences', 'trips.html') + link('pipeline', 'db', 'Data Pipeline', 'pipeline.html') +
      link('report', 'doc', 'Daily Report', 'report.html') + admin + '</nav>' +
      '<div class="side-foot"><div class="side-art"></div><div class="sys"><i></i><div><b>System Online</b><small>' + (thru ? 'Data through ' + esc(thru) : 'Signed in') + '</small></div></div>' +
      '<div class="who"><div>' + esc(ME.full_name) + '<small>' + esc(ME.email) + ' &middot; ' + esc(ME.role) + '</small></div><button class="btn out" id="logout">Log out</button></div></div></aside>';
  }
  function initials() { return ME.full_name.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(''); }
  function head(title, sub, opts) {
    opts = opts || {};
    var hi = D && D.exceptions ? D.exceptions.filter(function (e) { return e.priority === 'High'; }).length : 0;
    var date = opts.date || (D && D.meta ? '<div class="datepill">' + IC.cal + esc(D.meta.period_start) + ' &ndash; ' + esc(D.meta.period_end) + '</div>' : '');
    var health = D && D.meta ? '<div class="healthy"><i>&#10003;</i>Data up to date</div>' : '';
    var q = new URLSearchParams(location.search).get('q') || '';
    return '<div class="topbar"><form class="search" id="gsearch" role="search">' + IC.search + '<input id="gq" type="search" placeholder="Search loads or number plates" aria-label="Search" value="' + esc(q) + '"></form>' +
      '<div class="topright">' + date + '<a class="bell" href="reconciliation.html" aria-label="High priority exceptions">' + IC.bell + (hi ? '<b>' + hi + '</b>' : '') + '</a><div class="avatar" title="' + esc(ME.full_name) + '">' + esc(initials()) + '</div></div></div>' +
      '<div class="titlerow"><div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div>' + health + '</div>';
  }
  function layout(inner) {
    app.innerHTML = '<div class="layout">' + sidebar() + '<main>' + inner + '</main></div>';
    var lo = document.getElementById('logout');
    if (lo) lo.onclick = function () { fetch('/api/logout', { method: 'POST' }).then(function () { location.href = 'login.html'; }); };
    var gs = document.getElementById('gsearch');
    if (gs) gs.onsubmit = function (e) { e.preventDefault(); var v = document.getElementById('gq').value.trim(); location.href = 'reconciliation.html' + (v ? '?q=' + encodeURIComponent(v) : ''); };
  }
  function spark(vals, color) {
    var W = 120, H = 46, n = vals.length, mx = Math.max.apply(null, vals.concat([1])), mn = Math.min.apply(null, vals.concat([0]));
    var pts = vals.map(function (v, i) { return (i * W / Math.max(n - 1, 1)).toFixed(1) + ',' + (H - 4 - (v - mn) / ((mx - mn) || 1) * (H - 10)).toFixed(1); });
    return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,' + H + ' ' + pts.join(' ') + ' ' + W + ',' + H + '" fill="' + color + '" opacity=".13"/><polyline points="' + pts.join(' ') + '" fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  function kpi(l, v, s, cls, tone, icon, series) {
    tone = tone || ['blue', 'green', 'orange', 'purple'][kpiN++ % 4];
    var col = { blue: '#2563eb', green: '#16a34a', orange: '#f27b0c', purple: '#7c3aed' }[tone];
    var ic = icon || ['truck', 'scale', 'plant', 'alert'][['blue', 'green', 'orange', 'purple'].indexOf(tone)];
    return '<div class="card kpi ' + tone + '"><div class="l">' + IC[ic] + l + '</div><div class="v">' + v + '</div><div class="s ' + (cls || '') + '">' + s + '</div>' + (series ? spark(series, col) : '') + '</div>';
  }
  function bar(l, v, max, n, cls) {
    var w = max ? Math.max(0, Math.min(100, Math.abs(v) / max * 100)) : 0;
    return '<div class="bar"><div>' + l + '</div><div class="track"><div class="fill ' + (cls || '') + '" style="width:' + w + '%"></div></div><div class="num">' + n + '</div></div>';
  }
  function exTable(list, limit) {
    return '<div class="table"><table><thead><tr><th>Priority</th><th>Truck</th><th>Issue</th><th class="r">Impact</th><th class="r">Weighed</th></tr></thead><tbody>' +
      list.slice(0, limit).map(function (e) {
        return '<tr><td>' + pill(e.priority) + '</td><td><b>' + esc(e.plate) + '</b></td><td>' + esc(label(e.type)) + '<div class="sub">' + esc(e.detail) + '</div></td><td class="r"><b>' +
          (e.impact_t != null ? fmt(e.impact_t) + ' t' : '-') + '</b></td><td class="r">' + esc(e.at ? e.at.slice(5) : 'period') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  var pages = {
    overview: function () {
      var state = { day: null };
      function niceMax(v) { var p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1)))); var m = Math.ceil(v / p * 2) / 2 * p; return m < v ? m + p / 2 : m; }
      function loadsFor(day) { return D.loads.filter(function (l) { return !day || (l.at || '').slice(0, 10) === day; }); }
      function excFor(day) { return D.exceptions.filter(function (e) { return !day || (e.at && e.at.slice(0, 10) === day); }); }

      function twoBars(wb, pl) {
        var W = 430, H = 250, L = 44, R = 10, T = 26, B = 34, mx = niceMax(Math.max(wb, pl, 1)), ph = H - T - B, pw = W - L - R;
        function y(v) { return T + ph - v / mx * ph; }
        var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Weighbridge versus plant tonnes"><defs><linearGradient id="gb1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f6bff"/><stop offset="1" stop-color="#1747b8"/></linearGradient><linearGradient id="gb2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbae3c"/><stop offset="1" stop-color="#ec7410"/></linearGradient></defs>';
        for (var g = 0; g <= 5; g++) { var gv = mx * g / 5, gy = y(gv); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '" stroke="#e3eaf6"/><text x="' + (L - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end">' + (gv >= 1000 ? fmt(gv / 1000, 0) + 'k' : fmt(gv, 0)) + '</text>'; }
        var bw = pw / 2 - 36;
        [[wb, 'url(#gb1)', 'Weighbridge', 0], [pl, 'url(#gb2)', 'Plant receipts', 1]].forEach(function (b) {
          var x = L + 18 + b[3] * pw / 2, h = T + ph - y(b[0]);
          s += '<rect x="' + x.toFixed(1) + '" y="' + y(b[0]).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(h, 0).toFixed(1) + '" rx="6" fill="' + b[1] + '"/>' +
               '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y(b[0]) - 8).toFixed(1) + '" text-anchor="middle" style="font:700 13px Inter,sans-serif;fill:#10204a">' + fmt(b[0]) + ' t</text>' +
               '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + b[2] + '</text>';
        });
        return s + '</svg>';
      }
      function donut(g) {
        if (Math.abs(g.missing_trips_t) + Math.abs(g.under_declared_t) < 0.05) {
          return '<div class="donutrow"><svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="No tonnes missing"><circle cx="90" cy="90" r="62" fill="none" stroke="#bfe8cd" stroke-width="28"/><circle cx="90" cy="90" r="62" fill="none" stroke="#16a34a" stroke-width="28" stroke-dasharray="320 70" transform="rotate(-90 90 90)" stroke-linecap="round"/><text x="90" y="98" text-anchor="middle" style="font:800 34px Inter,sans-serif;fill:#16a34a">&#10003;</text></svg>' +
            '<div class="lg"><div><b style="margin:0">No missing tonnes</b></div><div style="display:block;color:#51628a;line-height:1.5">No missing trips or under-declared loads at this mine. Plant receipts differ from the weighbridge by only ' + fmt(Math.abs(g.other_t)) + ' t of normal measurement noise.</div></div></div>';
        }
        var parts = [['Missing trips', Math.abs(g.missing_trips_t), '#1d4ed8'], ['Under-declared', Math.abs(g.under_declared_t), '#f27b0c'], ['Other noise', Math.abs(g.other_t), '#9aa9c8']];
        var tot = parts.reduce(function (s, p) { return s + p[1]; }, 0) || 1, r = 62, c = 2 * Math.PI * r, off = 0, seg = '';
        parts.forEach(function (p) { var len = p[1] / tot * c; seg += '<circle cx="90" cy="90" r="' + r + '" fill="none" stroke="' + p[2] + '" stroke-width="28" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)"/>'; off += len; });
        var vals = [g.missing_trips_t, g.under_declared_t, g.other_t];
        return '<div class="donutrow"><svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Where the missing tonnes went"><circle cx="90" cy="90" r="' + r + '" fill="none" stroke="#e7edf8" stroke-width="28"/>' + seg +
          '<text x="90" y="88" text-anchor="middle" style="font:800 22px Inter,sans-serif;fill:#10204a">' + fmt(g.total_t) + ' t</text><text x="90" y="107" text-anchor="middle" style="font:500 11.5px Inter,sans-serif;fill:#51628a">Not received</text></svg>' +
          '<div class="lg">' + parts.map(function (p, i) { return '<div><i style="background:' + p[2] + '"></i>' + p[0] + '<b>' + fmt(vals[i]) + ' t</b></div>'; }).join('') + '</div></div>';
      }

      function render() {
        var ls = loadsFor(state.day), exc = excFor(state.day), g = D.gap;
        var wb = ls.reduce(function (s, l) { return s + (l.wb || 0); }, 0), pl = ls.reduce(function (s, l) { return s + (l.plant || 0); }, 0);
        var rec = ls.filter(function (l) { return l.has_receipt; });
        var rwb = rec.reduce(function (s, l) { return s + (l.wb || 0); }, 0), rpl = rec.reduce(function (s, l) { return s + (l.plant || 0); }, 0);
        var varPct = rwb ? (rpl - rwb) / rwb * 100 : 0, onTrack = Math.abs(varPct) <= 1.5;
        var plates = {}; ls.forEach(function (l) { plates[l.plate] = 1; });
        var hi = exc.filter(function (e) { return e.priority === 'High'; }).length;
        var excByDay = D.daily.map(function (d) { return D.exceptions.filter(function (e) { return e.at && e.at.slice(0, 10) === d.date; }).length; });
        var maxDay = Math.max.apply(null, D.daily.map(function (d) { return d.weighbridge_t - d.plant_t; }).concat([1]));
        var maxFuel = Math.max.apply(null, D.fuel.map(function (f) { return f.lpt; }));
        var scope = state.day ? state.day : 'whole period';
        var dateSel = '<div class="datepill">' + IC.cal + '<select id="dsel" aria-label="Day filter"><option value="">' + esc(D.meta.period_start) + ' &ndash; ' + esc(D.meta.period_end) + '</option>' +
          D.daily.map(function (d) { return '<option value="' + esc(d.date) + '"' + (state.day === d.date ? ' selected' : '') + '>' + esc(d.weekday.slice(0, 3)) + ' ' + esc(d.date) + '</option>'; }).join('') + '</select></div>';
        layout(head('Overview', esc(D.meta.site_name), { date: dateSel }) +
          '<div class="grid4">' +
          kpi('Loads Weighed', fmt(ls.length, 0), fmt(Object.keys(plates).length, 0) + ' trucks, ' + scope, '', 'blue', 'truck', D.daily.map(function (d) { return d.loads; })) +
          kpi('Weighbridge Tonnes', fmt(wb) + ' t', 'Net weight, ' + scope, '', 'green', 'scale', D.daily.map(function (d) { return d.weighbridge_t; })) +
          kpi('Received at Plant', fmt(pl) + ' t', (wb - pl >= 0 ? fmt(wb - pl) + ' t less than weighbridge' : fmt(pl - wb) + ' t more than weighbridge'), (wb - pl) > 1 ? 'bad' : 'ok', 'orange', 'plant', D.daily.map(function (d) { return d.plant_t; })) +
          kpi('Exceptions', fmt(exc.length, 0), hi + ' high priority', hi ? 'bad' : 'ok', 'purple', 'alert', excByDay) + '</div>' +
          '<div class="row"><section class="card" style="flex:3 1 520px"><div class="head"><div><h2>' + IC.grid + 'Weighbridge &amp; Plant</h2><div class="note" style="margin:0">Total tonnes at each control point, ' + scope + '</div></div>' +
          '<div class="legend"><span><i style="background:#2563eb"></i>Weighbridge</span><span><i style="background:#f27b0c"></i>Plant receipts</span></div></div>' +
          '<div class="split">' + twoBars(wb, pl) + '<div class="vari"><div><div class="k">Variance</div><div class="big" style="color:' + (onTrack ? '#16a34a' : '#dc2626') + '">' + fmt(Math.abs(varPct), 2) + '%</div><small>Average variance on received loads</small></div>' +
          '<div style="text-align:center"><div class="ok-badge" style="background:' + (onTrack ? '#16a34a' : '#dc2626') + '">' + (onTrack ? '&#10003;' : '!') + '</div><div class="k">' + (onTrack ? 'On Track' : 'Check loads') + '</div><small>Tolerance is 1.5%</small></div></div></div></section>' +
          '<section class="card" style="flex:2 1 340px"><h2>' + IC.donut + (g.total_t > 0.5 ? 'Where the ' + fmt(g.total_t, 0) + ' t went' : 'Missing tonnes') + '</h2><div class="note">Weighbridge tonnes not received at the plant, whole period</div>' + donut(g) + '</section></div>' +
          '<div class="row"><section class="card" style="flex:3 1 520px"><div class="head"><h2>' + IC.alert + 'Exceptions to review</h2><a href="reconciliation.html">View all ' + D.exceptions.length + ' &rarr;</a></div>' +
          (exc.length ? exTable(exc, 6) : '<div class="empty">No exceptions on this day.</div>') + '</section>' +
          '<section class="card" style="flex:2 1 340px"><h2>' + IC.trend + 'Tonnes not received, per day</h2><div class="note">Weighbridge minus plant receipts. Darker bars are days with missing trips</div>' +
          '<div class="cols">' + D.daily.map(function (d) { var v = d.weighbridge_t - d.plant_t; return '<div class="c">' + fmt(v, 1) + ' t<div class="b ' + (d.no_receipt ? 'hot' : '') + (state.day === d.date ? ' sel' : '') + '" style="height:' + Math.max(3, v / maxDay * 100) + '%"></div></div>'; }).join('') + '</div>' +
          '<div class="days">' + D.daily.map(function (d) { return '<div>' + esc(d.weekday.slice(0, 3)) + '</div>'; }).join('') + '</div></section></div>' +
          '<section class="card"><h2>' + IC.truck + 'Fuel per trip, by truck</h2><div class="note">Litres per trip over the whole period. The orange truck is flagged as a fuel anomaly</div>' +
          D.fuel.map(function (f) { return bar(esc(f.plate), f.lpt, maxFuel, fmt(f.lpt) + ' L', f.flag ? '' : 'grey'); }).join('') + '</section>');
        document.getElementById('dsel').onchange = function (e) { state.day = e.target.value || null; render(); };
      }
      render();
    },

    reconciliation: function () {
      var qp = new URLSearchParams(location.search).get('q') || '';
      var state = { filter: qp ? 'all' : 'flagged', q: qp, shown: 20, sel: null };
      var types = Object.keys(D.anomaly_counts).filter(function (t) { return D.loads.some(function (l) { return l.types.indexOf(t) >= 0; }); });
      state.sel = (D.loads.filter(function (l) { return l.types.indexOf('missing_trip') >= 0; })[0] || D.loads.filter(function (l) { return l.types.length; })[0] || D.loads[0]).id;

      function rows() {
        return D.loads.filter(function (l) {
          if (state.filter === 'flagged' && !l.types.length) return false;
          if (state.filter === 'noreceipt' && l.has_receipt) return false;
          if (state.filter.indexOf('t:') === 0 && l.types.indexOf(state.filter.slice(2)) < 0) return false;
          var q = state.q.trim().toLowerCase();
          return !q || l.id.toLowerCase().indexOf(q) >= 0 || (l.plate || '').toLowerCase().indexOf(q) >= 0;
        });
      }
      function detail(l) {
        var why = l.types.length ? l.types.map(function (t) { return '<b>' + esc(label(t)) + '</b>'; }).join(', ') : 'No anomaly detected.';
        var expl = '';
        if (!l.has_receipt) expl = 'No plant receipt exists for this load, and the last GPS ping is ' + fmt(l.km, 1) + ' km from the plant.';
        else if (l.types.indexOf('under_declared') >= 0) expl = 'The plant received ' + fmt(-l.var, 2) + ' t less than the weighbridge recorded.';
        else if (l.types.indexOf('overloaded') >= 0) expl = 'Net weight ' + fmt(l.wb, 2) + ' t is above the 36 t limit.';
        else expl = 'Weighbridge and plant agree within normal measurement noise (' + fmt(l.var, 2) + ' t).';
        var plateNote = l.plate_rec === l.plate ? 'Plate recorded correctly' : 'Recorded as <b>' + esc(l.plate_rec) + '</b>, matched to ' + esc(l.plate) + ' (' + esc(l.match) + ')';
        return '<div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start"><div><div class="sub">Selected load</div><h2 style="font-size:20px;margin:2px 0 0">' + esc(l.id) + ' &middot; ' + esc(l.plate) + '</h2></div>' +
          (l.types.length ? pill(prio(l.types[0])) : '<span class="pill good">Reconciled</span>') + '</div>' +
          '<div class="box" style="margin-top:16px"><b>' + why + '</b>' + expl + '</div>' +
          '<h3 style="margin:18px 0 10px;font-size:13px">Evidence timeline</h3>' +
          '<div class="tl"><div class="dot"></div><div><div class="t">Weighbridge ticket ' + esc(l.ticket) + '</div><div class="m">Gross ' + fmt(l.gross, 2) + ' t, tare ' + fmt(l.tare, 2) + ' t &middot; ' + esc(l.at) + '</div></div><div class="r">' + fmt(l.wb, 2) + ' t</div></div>' +
          '<div class="tl"><div class="dot ' + (l.plate_rec === l.plate ? 'ok' : 'warn') + '"></div><div><div class="t">Plate check</div><div class="m">' + plateNote + '</div></div><div></div></div>' +
          '<div class="tl"><div class="dot ' + (l.reached ? 'ok' : 'bad') + '"></div><div><div class="t">Last GPS ping</div><div class="m">' + esc(l.ping_at || 'none') + ' &middot; ' + fmt(l.km, 2) + ' km from plant</div></div><div class="r">' + (l.reached ? 'At plant' : 'Not at plant') + '</div></div>' +
          '<div class="tl"><div class="dot ' + (l.has_receipt ? '' : 'bad') + '"></div><div><div class="t">Plant receipt ' + esc(l.receipt || '') + '</div><div class="m">' + (l.has_receipt ? esc(l.receipt_at) : 'No receipt recorded') + '</div></div><div class="r">' + (l.has_receipt ? fmt(l.plant, 2) + ' t' : '-') + '</div></div>';
      }
      function draw() {
        var all = rows(), vis = all.slice(0, state.shown), sel = D.loads.filter(function (l) { return l.id === state.sel; })[0];
        document.getElementById('rtable').innerHTML = '<div class="table"><table><thead><tr><th>Load</th><th>Truck</th><th class="r">Weighbr. t</th><th class="r">Plant t</th><th class="r">Variance</th><th>Flags</th></tr></thead><tbody>' +
          vis.map(function (l) {
            return '<tr class="' + (l.id === state.sel ? 'sel' : '') + '"><td><button class="link" data-id="' + esc(l.id) + '">' + esc(l.id) + '</button></td><td>' + esc(l.plate) + '</td><td class="r">' + fmt(l.wb, 2) + '</td><td class="r">' + fmt(l.plant, 2) + '</td><td class="r ' + (l.var != null && l.var < -1 ? 'bad' : '') + '"><b>' + (l.var == null ? 'no receipt' : fmt(l.var, 2) + ' t') + '</b></td><td>' + (l.types.map(function (t) { return pill(label(t)); }).join(' ') || '<span class="sub">none</span>') + '</td></tr>';
          }).join('') + '</tbody></table></div><div class="sub" style="padding-top:12px">Showing ' + vis.length + ' of ' + all.length + ' loads' +
          (all.length > vis.length ? ' &middot; <button class="link" id="more">Show 20 more</button>' : '') + '</div>';
        document.getElementById('rdetail').innerHTML = sel ? detail(sel) : '<div class="empty">No load selected</div>';
        Array.prototype.forEach.call(document.querySelectorAll('button[data-id]'), function (b) { b.onclick = function () { state.sel = b.getAttribute('data-id'); draw(); }; });
        var m = document.getElementById('more'); if (m) m.onclick = function () { state.shown += 20; draw(); };
      }
      layout(head('Load reconciliation', 'Every load matched across weighbridge ticket, plant receipt and GPS trace') +
        '<div class="row" style="align-items:flex-end"><div style="flex:2 1 220px"><label for="q">Search</label><input id="q" type="text" placeholder="Load id or number plate" style="width:100%"></div>' +
        '<div style="flex:1 1 200px"><label for="f">Show</label><select id="f" style="width:100%"><option value="flagged">Flagged loads</option><option value="all">All loads</option><option value="noreceipt">No plant receipt</option>' +
        types.map(function (t) { return '<option value="t:' + t + '">' + esc(label(t)) + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="row"><section class="card" style="flex:3 1 520px" id="rtable"></section><section class="card" style="flex:2 1 340px" id="rdetail"></section></div>');
      document.getElementById('q').value = qp; document.getElementById('f').value = state.filter;
      document.getElementById('q').value = state.q;
      document.getElementById('q').oninput = function (e) { state.q = e.target.value; state.shown = 20; draw(); };
      document.getElementById('f').onchange = function (e) { state.filter = e.target.value; state.shown = 20; draw(); };
      draw();
    },

    trips: function () {
      var S = D.site, state = { i: 0, map: null, trip: null };
      var traced = D.trips.map(function (t) {
        var d = 0, p = t.pings;
        for (var k = 1; k < p.length; k++) d += km(p[k - 1].lat, p[k - 1].lon, p[k].lat, p[k].lon);
        var mins = p.length > 1 ? (new Date(p[p.length - 1].t.replace(' ', 'T')) - new Date(p[0].t.replace(' ', 'T'))) / 60000 : 0;
        return { km: d, mins: mins };
      });
      var totKm = traced.reduce(function (s, x) { return s + x.km; }, 0);
      var avgMin = traced.length ? traced.reduce(function (s, x) { return s + x.mins; }, 0) / traced.length : 0;
      var reachedN = D.loads.filter(function (l) { return l.reached; }).length;
      var notN = D.loads.length - reachedN;
      var pct = D.loads.length ? reachedN / D.loads.length * 100 : 0;
      function loadOf(id) { return D.loads.filter(function (x) { return x.id === id; })[0] || {}; }
      function hm(m) { return Math.floor(m / 60) + 'h ' + ('0' + Math.round(m % 60)).slice(-2) + ' min'; }

      function loadLeaflet(cb) {
        if (window.L) return cb();
        var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
        var js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; js.onload = cb;
        js.onerror = function () { document.getElementById('lmap').innerHTML = '<div class="note" style="padding:20px">The map could not load. Check your internet connection and refresh.</div>'; };
        document.head.appendChild(js);
      }

      function drawTrip() {
        var t = D.trips[state.i], l = loadOf(t.load), arrived = !!l.reached;
        var pathKm = traced[state.i].km, mins = traced[state.i].mins;
        if (state.map) {
          if (state.trip) state.map.removeLayer(state.trip);
          var g = L.featureGroup(), ll = t.pings.map(function (p) { return [p.lat, p.lon]; });
          if (ll.length) {
            L.polyline(ll, { color: '#f27b0c', weight: 4, opacity: .95 }).addTo(g);
            t.pings.forEach(function (p) { L.circleMarker([p.lat, p.lon], { radius: 4, color: '#f27b0c', fillColor: '#fff', fillOpacity: 1, weight: 2 }).bindTooltip(p.t.slice(11)).addTo(g); });
            var last = ll[ll.length - 1];
            L.circleMarker(last, { radius: 11, color: arrived ? '#16a34a' : '#dc2626', fillColor: arrived ? '#16a34a' : '#dc2626', fillOpacity: .25, weight: 3 }).bindTooltip(arrived ? 'Last ping: inside plant geofence' : 'Last ping: ' + fmt(l.km, 1) + ' km from plant').addTo(g);
          }
          g.addTo(state.map); state.trip = g;
          var all = L.featureGroup([g, state.fixed]); state.map.fitBounds(all.getBounds().pad(0.15));
        }
        document.getElementById('info').innerHTML =
          '<div class="head"><h2>' + IC.pin + 'Trip result</h2>' + (arrived ? '<span class="pill good">Within geofence</span>' : '<span class="pill high">Outside geofence</span>') + '</div>' +
          '<div class="tripbanner ' + (arrived ? 'ok' : 'bad') + '"><div class="tick">' + (arrived ? '&#10003;' : '!') + '</div><div><b>' + (arrived ? 'Trip completed' : 'Truck did not reach the plant') + '</b><br><span>' +
          (arrived ? 'Last GPS ping is inside the plant geofence and a receipt exists.' : 'Last GPS ping is ' + fmt(l.km, 1) + ' km from the plant and there is no plant receipt.') + '</span></div></div>' +
          '<div class="tgrid">' +
          '<div class="tbox"><small>Load ID</small><b>' + esc(l.id) + '</b></div><div class="tbox"><small>Truck</small><b>' + esc(l.plate) + '</b></div><div class="tbox"><small>Load</small><b>' + fmt(l.wb, 1) + ' t</b></div>' +
          '<div class="tbox"><small>From</small><b>' + esc(l.pit || 'Pit') + '</b></div><div class="tbox"><small>To</small><b>Plant</b></div><div class="tbox"><small>Weighed</small><b>' + esc((l.at || '').slice(11, 16)) + '</b></div>' +
          '<div class="tbox"><small>Traced distance</small><b>' + fmt(pathKm, 1) + ' km</b></div><div class="tbox"><small>Traced time</small><b>' + hm(mins) + '</b></div><div class="tbox"><small>GPS pings</small><b>' + t.pings.length + '</b></div></div>';
        var rows = document.querySelectorAll('#recent tr[data-i]');
        for (var r = 0; r < rows.length; r++) rows[r].classList.toggle('sel', +rows[r].getAttribute('data-i') === state.i);
        document.getElementById('trip').value = state.i;
      }

      function initMap() {
        state.map = L.map('lmap', { scrollWheelZoom: false });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(state.map);
        var f = L.featureGroup();
        L.circle([S.plant.lat, S.plant.lon], { radius: S.plant.radius_km * 1000, color: '#7c3aed', fillColor: '#7c3aed', fillOpacity: .18, weight: 2 }).addTo(f);
        L.circleMarker([S.plant.lat, S.plant.lon], { radius: 7, color: '#7c3aed', fillColor: '#7c3aed', fillOpacity: 1 }).bindTooltip('Plant (' + S.plant.radius_km + ' km geofence)', { permanent: true, direction: 'top' }).addTo(f);
        L.circleMarker([S.weighbridge.lat, S.weighbridge.lon], { radius: 7, color: '#dc2626', fillColor: '#dc2626', fillOpacity: 1 }).bindTooltip('Weighbridge', { permanent: true, direction: 'top' }).addTo(f);
        S.pits.forEach(function (p) { L.circleMarker([p.lat, p.lon], { radius: 6, color: '#16a34a', fillColor: '#16a34a', fillOpacity: 1 }).bindTooltip(p.name, { permanent: true, direction: 'top' }).addTo(f); });
        f.addTo(state.map); state.fixed = f;
        drawTrip();
        setTimeout(function () { state.map.invalidateSize(); drawTrip(); }, 250);
      }

      var circ = 2 * Math.PI * 62, okLen = circ * pct / 100;
      layout(head('Trips and Geofences', 'Track truck movements, verify routes and monitor geofence compliance') +
        '<div class="grid4">' +
        kpi('Loads Tracked', fmt(D.loads.length, 0), 'Weighbridge loads in this period', '', 'blue', 'truck') +
        kpi('Geofence Compliance', fmt(pct, 1) + '%', fmt(reachedN, 0) + ' of ' + fmt(D.loads.length, 0) + ' loads reached the plant', pct < 98 ? 'bad' : 'ok', 'green', 'pin') +
        kpi('Distance Traced', fmt(totKm, 1) + ' km', 'Across ' + traced.length + ' traced trips', '', 'orange', 'trend') +
        kpi('Avg Traced Trip', hm(avgMin), 'Weighbridge to last ping', '', 'purple', 'cal') + '</div>' +
        '<div class="row"><section class="card" style="flex:3 1 560px"><div class="head"><div><h2>' + IC.pin + 'Live Trips &amp; Geofence Monitor</h2><div class="note" style="margin:0">Real map, GPS pings from the pipeline. Data is synthetic.</div></div>' +
        '<select id="trip" aria-label="Choose a trip">' + D.trips.map(function (t, i) { var l = loadOf(t.load); return '<option value="' + i + '">' + esc(t.load) + ' · ' + esc(l.plate) + (l.reached ? ' (arrived)' : ' (did not arrive)') + '</option>'; }).join('') + '</select></div>' +
        '<div id="lmap" class="lmap"></div>' +
        '<div class="mlegend"><span><i style="background:#16a34a"></i>Pit</span><span><i style="background:#dc2626"></i>Weighbridge</span><span><i style="background:#7c3aed"></i>Plant geofence</span><span><i style="background:#f27b0c"></i>GPS route</span></div></section>' +
        '<section class="card" style="flex:2 1 320px" id="info"></section></div>' +
        '<div class="row"><section class="card" style="flex:1 1 320px"><div class="head"><h2>' + IC.donut + 'Geofence Performance</h2></div>' +
        '<div class="donutrow"><svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label="Share of loads that reached the plant"><circle cx="90" cy="90" r="62" fill="none" stroke="#fde2de" stroke-width="28"/>' +
        '<circle cx="90" cy="90" r="62" fill="none" stroke="#16a34a" stroke-width="28" stroke-dasharray="' + okLen.toFixed(2) + ' ' + (circ - okLen).toFixed(2) + '" transform="rotate(-90 90 90)"/>' +
        '<text x="90" y="88" text-anchor="middle" style="font:800 26px Inter,sans-serif;fill:#10204a">' + fmt(pct, 1) + '%</text><text x="90" y="107" text-anchor="middle" style="font:500 11.5px Inter,sans-serif;fill:#51628a">Compliant</text></svg>' +
        '<div class="lg"><div><i style="background:#16a34a"></i>Reached plant<b>' + fmt(reachedN, 0) + '</b></div><div><i style="background:#f87171"></i>Did not reach<b>' + fmt(notN, 0) + '</b></div></div></div></section>' +
        '<section class="card" style="flex:2 1 460px"><div class="head"><h2>' + IC.truck + 'Traced Trips</h2></div><table id="recent"><thead><tr><th>Load</th><th>Truck</th><th>Weighed</th><th>Load</th><th>Status</th></tr></thead><tbody>' +
        D.trips.map(function (t, i) { var l = loadOf(t.load); return '<tr data-i="' + i + '" style="cursor:pointer"><td>' + esc(l.id) + '</td><td><b>' + esc(l.plate) + '</b></td><td>' + esc((l.at || '').slice(5, 16)) + '</td><td>' + fmt(l.wb, 1) + ' t</td><td>' + (l.reached ? '<span class="pill good">Completed</span>' : '<span class="pill high">Not arrived</span>') + '</td></tr>'; }).join('') +
        '</tbody></table></section></div>');

      document.getElementById('trip').onchange = function (e) { state.i = +e.target.value; drawTrip(); };
      document.querySelectorAll('#recent tr[data-i]').forEach(function (tr) { tr.onclick = function () { state.i = +tr.getAttribute('data-i'); drawTrip(); }; });
      drawTrip();
      loadLeaflet(initMap);
    },
    pipeline: function () {
      var q = D.quality, P = D.pipeline;
      var noRec = D.loads.filter(function (l) { return !l.has_receipt; }).length;
      var tickets = P.tables.filter(function (t) { return t.table === 'cleaned.weighbridge_tickets'; })[0].rows;
      layout(head('Data pipeline health', 'Row counts for your mine, plus what the cleaning step fixed') +
        '<div class="grid4">' + kpi('Tickets cleaned', fmt(tickets, 0), 'Weighbridge tickets after cleaning', '', null, 'doc') +
        kpi('Duplicates removed', fmt(q.duplicates, 0), 'Same truck, weights and time window', '', null, 'check') +
        kpi('Plates corrected', fmt(q.plates_fixed, 0), fmt(q.unmatched, 0) + ' could not be matched', '', null, 'truck') +
        kpi('Late tickets', fmt(q.late, 0), 'Received over 2 h after weighing', '', null, 'alert') + '</div>' +
        '<section class="card"><h2>Layers</h2><div class="note">Cleaned fixes types and entities; gold is the star schema</div><div class="row">' +
        [['Cleaned', P.cleaned_total, 'Typed, deduplicated, plates resolved', '#e7f0ff'], ['Gold', P.gold_total, 'loads in fact_load, plus ' + (P.tables.filter(function (t) { return t.table === 'gold.fact_anomaly'; })[0].rows) + ' anomalies', '#e3f6ec']]
          .map(function (x) { return '<div style="flex:1 1 200px;border-radius:10px;padding:14px 16px;background:' + x[3] + '"><div class="sub" style="font-weight:600;color:#3c4043">' + x[0] + '</div><div style="font-size:24px;font-weight:600">' + fmt(x[1], 0) + '</div><div class="sub" style="color:#3c4043">' + x[2] + '</div></div>'; }).join('') + '</div></section>' +
        '<div class="row"><section class="card" style="flex:3 1 480px"><h2>Sources</h2><div class="table"><table><thead><tr><th>Source</th><th>Type</th><th class="r">Rows</th><th>From</th><th>To</th></tr></thead><tbody>' +
        D.sources.map(function (s) { return '<tr><td><b>' + esc(s.name) + '</b></td><td>' + esc(s.kind) + '</td><td class="r">' + fmt(s.rows, 0) + '</td><td>' + esc(s.first) + '</td><td>' + esc(s.last) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' +
        '<section class="card" style="flex:2 1 300px"><h2>Cleaning results</h2><div class="note">From the cleaning step</div>' +
        [['Duplicate tickets removed', q.duplicates], ['Plate numbers corrected', q.plates_fixed], ['Plates unmatched', q.unmatched], ['Late tickets flagged', q.late], ['Loads without a plant receipt', noRec]]
          .map(function (x) { return '<div class="tl" style="grid-template-columns:minmax(0,1fr) auto;padding-bottom:8px"><div class="t">' + x[0] + '</div><div class="r">' + fmt(x[1], 0) + '</div></div>'; }).join('') + '</section></div>' +
        '<section class="card"><h2>Your tables</h2><div class="table"><table><thead><tr><th>Table</th><th class="r">Rows</th></tr></thead><tbody>' +
        P.tables.map(function (t) { return '<tr><td>' + esc(t.table) + '</td><td class="r">' + fmt(t.rows, 0) + '</td></tr>'; }).join('') + '</tbody></table></div></section>');
    },

    team: function () {
      if (ME.role !== 'admin') { layout(head('Team', 'Your mine\'s users') + '<div class="card"><div class="empty">Only admins can manage the team.</div></div>'); return; }
      layout(head('Team', 'People who can log in to ' + esc(ME.mine_name)) +
        '<div class="row"><section class="card" style="flex:3 1 420px"><h2>Users</h2><div id="tlist" class="table"></div></section>' +
        '<section class="card" style="flex:2 1 320px"><h2>Add a person</h2><div class="note">They log in with this email and password. Share the password in person, not by email.</div>' +
        '<form id="nu" style="display:flex;flex-direction:column;gap:12px"><div><label for="fn">Full name</label><input id="fn" required style="width:100%"></div>' +
        '<div><label for="em">Email</label><input id="em" type="email" required style="width:100%"></div>' +
        '<div><label for="pw">Temporary password (10+ characters)</label><input id="pw" type="password" minlength="10" required style="width:100%"></div>' +
        '<div><label for="ro">Role</label><select id="ro" style="width:100%"><option value="staff">Staff (view only)</option><option value="admin">Admin (can manage team)</option></select></div>' +
        '<button class="btn" type="submit">Add person</button><div id="msg" class="sub" role="status"></div></form></section></div>');
      function load() {
        fetch('/api/users').then(function (r) { return r.json(); }).then(function (list) {
          document.getElementById('tlist').innerHTML = '<table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>' +
            list.map(function (u) { return '<tr><td><b>' + esc(u.full_name) + '</b></td><td>' + esc(u.email) + '</td><td>' + esc(u.role) + '</td><td class="r">' +
              (u.user_id === ME.user_id ? '<span class="sub">you</span>' : '<button class="link" data-del="' + u.user_id + '">Remove</button>') + '</td></tr>'; }).join('') + '</tbody></table>';
          Array.prototype.forEach.call(document.querySelectorAll('button[data-del]'), function (b) {
            b.onclick = function () { if (confirm('Remove this person?')) fetch('/api/users/' + b.getAttribute('data-del'), { method: 'DELETE' }).then(load); };
          });
        });
      }
      document.getElementById('nu').onsubmit = function (e) {
        e.preventDefault();
        var msg = document.getElementById('msg'); msg.textContent = 'Saving...';
        fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_name: document.getElementById('fn').value, email: document.getElementById('em').value, password: document.getElementById('pw').value, role: document.getElementById('ro').value }) })
          .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) { if (x.ok) { msg.textContent = 'Added.'; document.getElementById('nu').reset(); load(); } else msg.textContent = x.j.detail || 'Could not add this person.'; });
      };
      load();
    },

    report: function () {
      var r = D.report, d = r.day;
      document.body.style.background = '#dde5f1';
      app.innerHTML = '<div class="phone"><header><div class="av">M</div><div><div style="font-size:15px;font-weight:600">Mine-to-Market</div><div style="font-size:12px;color:#c9ccd2">Daily summary &middot; ' + esc(D.meta.site_name.replace(' (synthetic data)', '')) + '</div></div></header>' +
        '<div class="body"><div class="chip">' + esc(d.weekday) + ' ' + esc(d.date) + '</div><div class="bubble"><b>Reconciliation for ' + esc(d.date) + '</b>' +
        [['Loads weighed', fmt(d.loads, 0)], ['Weighbridge', fmt(d.weighbridge_t) + ' t'], ['Received at plant', fmt(d.plant_t) + ' t'], ['Variance', fmt(d.variance_t) + ' t (' + fmt(d.variance_pct, 2) + '%)'], ['Loads without receipt', fmt(d.no_receipt, 0)], ['Exceptions', fmt(r.exceptions_that_day, 0)]]
          .map(function (x) { return '<div class="kv"><span>' + x[0] + '</span><b style="display:inline">' + x[1] + '</b></div>'; }).join('') + '</div>' +
        (r.top ? '<div class="bubble"><b>Top exception</b>' + esc(r.top.plate) + ': ' + esc(label(r.top.type)) + ' (' + esc(r.top.detail) + ').</div>' : '<div class="bubble">No exceptions on this day.</div>') +
        '<div class="rbar"><a class="rbtn wa" id="wa" target="_blank" rel="noopener">Send on WhatsApp</a><button class="rbtn" id="copy" type="button">Copy message</button><a class="rbtn" id="mail">Email it</a></div>' +
        '<div class="sub" style="text-align:center;margin-top:10px">Opens WhatsApp with this summary ready to send. Automatic daily sending is planned.</div>' +
        '<a href="overview.html" class="rback">&larr; Back to dashboard</a></div></div>';
      var site = D.meta.site_name.replace(' (synthetic data)', '');
      var msg = ['Mine-to-Market daily summary', site, d.weekday + ' ' + d.date, '',
        'Loads weighed: ' + fmt(d.loads, 0), 'Weighbridge: ' + fmt(d.weighbridge_t) + ' t', 'Received at plant: ' + fmt(d.plant_t) + ' t',
        'Variance: ' + fmt(d.variance_t) + ' t (' + fmt(d.variance_pct, 2) + '%)', 'Loads without receipt: ' + fmt(d.no_receipt, 0),
        'Exceptions: ' + fmt(r.exceptions_that_day, 0)]
        .concat(r.top ? ['', 'Top exception: ' + r.top.plate + ', ' + label(r.top.type) + ' (' + r.top.detail + ')'] : ['', 'No exceptions on this day.']).join('\n');
      document.getElementById('wa').href = 'https://wa.me/?text=' + encodeURIComponent(msg);
      document.getElementById('mail').href = 'mailto:?subject=' + encodeURIComponent('Daily summary ' + d.date) + '&body=' + encodeURIComponent(msg);
      document.getElementById('copy').onclick = function () {
        var b = this;
        (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Copy failed'; });
      };
    }
  };

  function go() {
    fetch('/api/me').then(function (r) { if (r.status === 401) { location.href = 'login.html'; return null; } return r.json(); }).then(function (me) {
      if (!me) return;
      ME = me;
      kpiN = 0;
      if (page === 'team') { pages.team(); return; }
      return fetch('/api/dashboard').then(function (r) { return r.json(); }).then(function (d) {
        D = d;
        if (D.empty) {
          layout(head('Welcome', esc(ME.mine_name)) + '<div class="card"><h2>No data yet</h2><div class="note">Your mine has no loads in the system. Uploading your own files is not built yet. To see the dashboards with sample data, log in with one of the demo mine accounts.</div></div>');
          return;
        }
        kpiN = 0; pages[page]();
      });
    }).catch(function () { app.innerHTML = '<div class="empty">Could not reach the server. Is it running? (uvicorn server:app)</div>'; });
  }
  go();
})();

// Chart animations: bars grow, donut draws, sparklines draw, progress bars slide in
(function () {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var EASE = 'cubic-bezier(.22,1,.36,1)';

  function play(root) {
    // 1. SVG bar chart (weighbridge vs plant)
    root.querySelectorAll('svg.chart rect[rx]:not([data-anim])').forEach(function (r, i) {
      r.setAttribute('data-anim', 1);
      r.style.transformBox = 'fill-box';
      r.style.transformOrigin = '50% 100%';
      r.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 1000, delay: 150 + i * 150, easing: EASE, fill: 'backwards' });
    });

    // 2. Donut segments draw one after another
    var seg = 0;
    root.querySelectorAll('.donutrow svg circle[stroke-dasharray]:not([data-anim])').forEach(function (c) {
      c.setAttribute('data-anim', 1);
      var to = c.getAttribute('stroke-dasharray'), len = parseFloat(to) || 0, total = 2 * Math.PI * 62;
      c.animate([{ strokeDasharray: '0 ' + total }, { strokeDasharray: to }], { duration: 900, delay: 200 + seg * 350, easing: EASE, fill: 'backwards' });
      seg++;
    });

    // 3. Sparklines in the KPI cards draw left to right
    root.querySelectorAll('svg.spark:not([data-anim])').forEach(function (s, i) {
      s.setAttribute('data-anim', 1);
      var line = s.querySelector('polyline'), area = s.querySelector('polygon');
      if (line) {
        line.setAttribute('pathLength', 1);
        line.style.strokeDasharray = 1;
        line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1200, delay: 250 + i * 120, easing: 'ease-out', fill: 'backwards' });
      }
      if (area) area.animate([{ opacity: 0 }, { opacity: 0.13 }], { duration: 900, delay: 700 + i * 120, fill: 'backwards' });
    });

    // 4. Per-day columns grow from the bottom
    root.querySelectorAll('.cols .b:not([data-anim])').forEach(function (b, i) {
      b.setAttribute('data-anim', 1);
      b.style.transformOrigin = '50% 100%';
      b.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 800, delay: 150 + i * 90, easing: EASE, fill: 'backwards' });
    });

    // 5. Progress bars slide in
    root.querySelectorAll('.bar .fill:not([data-anim])').forEach(function (f, i) {
      f.setAttribute('data-anim', 1);
      f.style.transformOrigin = '0 50%';
      f.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: 150 + i * 90, easing: EASE, fill: 'backwards' });
    });
  }

  var queued = false;
  function schedule() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; play(document); }); }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();
})();