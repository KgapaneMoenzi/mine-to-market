(function () {
  var D = window.DASHBOARD;
  var app = document.getElementById('app');
  var page = document.body.getAttribute('data-page');
  var NAV = [['overview', 'Overview', 'index.html'], ['reconciliation', 'Reconciliation', 'reconciliation.html'],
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
  function sidebar() {
    return '<aside><div class="brand"><div class="logo">M</div>Mine-to-Market</div>' +
      '<div class="site"><small>Site</small>' + esc(D.meta.site_name.replace(' (synthetic data)', '')) + '</div>' +
      '<nav aria-label="Main">' + NAV.map(function (n) { return '<a href="' + n[2] + '"' + (n[0] === page ? ' class="active"' : '') + '>' + n[1] + '</a>'; }).join('') + '</nav></aside>';
  }
  function head(title, sub) {
    return '<div class="head"><div><h1>' + title + '</h1><div class="sub">' + sub + '</div></div><span class="tag">Synthetic data</span></div>';
  }
  function layout(inner) { app.innerHTML = '<div class="layout">' + sidebar() + '<main>' + inner + '</main></div>'; }
  function kpi(l, v, s, cls) { return '<div class="card kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s ' + (cls || '') + '">' + s + '</div></div>'; }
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
      var k = D.kpis, g = D.gap, hi = D.exceptions.filter(function (e) { return e.priority === 'High'; }).length;
      var maxT = Math.max(k.weighbridge_t, k.plant_t);
      var gapMax = Math.max(Math.abs(g.missing_trips_t), Math.abs(g.under_declared_t), Math.abs(g.other_t), 1);
      var maxDay = Math.max.apply(null, D.daily.map(function (d) { return d.weighbridge_t - d.plant_t; }).concat([1]));
      var maxFuel = Math.max.apply(null, D.fuel.map(function (f) { return f.lpt; }));
      layout(head('Overview', esc(D.meta.period_start) + ' to ' + esc(D.meta.period_end) + ' &middot; ' + esc(D.meta.site_name)) +
        '<div class="grid4">' +
        kpi('Loads weighed', fmt(k.loads, 0), fmt(k.trucks, 0) + ' trucks') +
        kpi('Weighbridge tonnes', fmt(k.weighbridge_t) + ' t', 'Net weight, all loads') +
        kpi('Received at plant', fmt(k.plant_t) + ' t', fmt(g.total_t) + ' t less than weighbridge', 'bad') +
        kpi('Exceptions', fmt(k.exceptions, 0), hi + ' high priority', 'bad') + '</div>' +
        '<div class="row"><section class="card" style="flex:3 1 400px"><h2>Weighbridge to plant</h2><div class="note">Total tonnes at each control point</div>' +
        bar('Weighbridge', k.weighbridge_t, maxT, fmt(k.weighbridge_t) + ' t') + bar('Plant receipts', k.plant_t, maxT, fmt(k.plant_t) + ' t') +
        '<div class="sub">Average variance on received loads: ' + fmt(k.variance_pct, 2) + '%</div></section>' +
        '<section class="card" style="flex:2 1 320px"><h2>Where the ' + fmt(g.total_t, 0) + ' t went</h2><div class="note">Weighbridge tonnes not received at the plant</div>' +
        bar('Missing trips', g.missing_trips_t, gapMax, fmt(g.missing_trips_t) + ' t', 'grey') +
        bar('Under-declared', g.under_declared_t, gapMax, fmt(g.under_declared_t) + ' t') +
        bar('Other noise', g.other_t, gapMax, fmt(g.other_t) + ' t', 'tan') + '</section></div>' +
        '<div class="row"><section class="card" style="flex:3 1 420px"><div class="head"><h2>Exceptions to review</h2><a href="reconciliation.html">View all ' + D.exceptions.length + '</a></div>' +
        exTable(D.exceptions, 8) + '</section>' +
        '<section class="card" style="flex:2 1 320px"><h2>Tonnes not received, per day</h2><div class="note">Weighbridge minus plant receipts. Darker bars are the days with missing trips</div>' +
        '<div class="cols">' + D.daily.map(function (d) { var v = d.weighbridge_t - d.plant_t; return '<div class="c">' + fmt(v, 0) + '<div class="b ' + (d.no_receipt ? 'hot' : '') + '" style="height:' + Math.max(2, v / maxDay * 100) + '%"></div></div>'; }).join('') + '</div>' +
        '<div class="days">' + D.daily.map(function (d) { return '<div>' + esc(d.weekday) + '</div>'; }).join('') + '</div></section></div>' +
        '<section class="card"><h2>Fuel per trip, by truck</h2><div class="note">Litres per trip over the whole period. The highlighted truck is flagged as a fuel anomaly</div>' +
        D.fuel.map(function (f) { return bar(esc(f.plate), f.lpt, maxFuel, fmt(f.lpt) + ' L', f.flag ? '' : 'grey'); }).join('') + '</section>');
    },

    reconciliation: function () {
      var state = { filter: 'flagged', q: '', shown: 20, sel: null };
      var types = Object.keys(D.anomaly_counts).filter(function (t) { return D.loads.some(function (l) { return l.types.indexOf(t) >= 0; }); });
      state.sel = (D.loads.filter(function (l) { return l.types.indexOf('missing_trip') >= 0; })[0] || D.loads[0]).id;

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
      document.getElementById('q').oninput = function (e) { state.q = e.target.value; state.shown = 20; draw(); };
      document.getElementById('f').onchange = function (e) { state.filter = e.target.value; state.shown = 20; draw(); };
      draw();
    },

    trips: function () {
      var S = D.site, state = { i: 0 };
      var pts = [[S.plant.lat, S.plant.lon], [S.weighbridge.lat, S.weighbridge.lon]].concat(S.pits.map(function (p) { return [p.lat, p.lon]; }));
      D.trips.forEach(function (t) { t.pings.forEach(function (p) { pts.push([p.lat, p.lon]); }); });
      var minLat = Math.min.apply(null, pts.map(function (p) { return p[0]; })), maxLat = Math.max.apply(null, pts.map(function (p) { return p[0]; }));
      var minLon = Math.min.apply(null, pts.map(function (p) { return p[1]; })), maxLon = Math.max.apply(null, pts.map(function (p) { return p[1]; }));
      var cosl = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180), W = 720, pad = 50;
      var spanX = (maxLon - minLon) * cosl, spanY = maxLat - minLat, scale = (W - 2 * pad) / spanX, H = spanY * scale + 2 * pad;
      function X(lon) { return pad + (lon - minLon) * cosl * scale; }
      function Y(lat) { return pad + (maxLat - lat) * scale; }
      var rpx = S.plant.radius_km / 111.19 * scale;

      function draw() {
        var t = D.trips[state.i], l = D.loads.filter(function (x) { return x.id === t.load; })[0], arrived = l.reached;
        var line = t.pings.map(function (p) { return X(p.lon).toFixed(1) + ',' + Y(p.lat).toFixed(1); }).join(' ');
        var svg = '<svg class="map" viewBox="0 0 ' + W + ' ' + H.toFixed(0) + '" role="img" aria-label="Map of GPS pings for load ' + esc(t.load) + '">' +
          '<circle cx="' + X(S.plant.lon).toFixed(1) + '" cy="' + Y(S.plant.lat).toFixed(1) + '" r="' + rpx.toFixed(1) + '" fill="#e9edf2" stroke="#8a929c" stroke-width="1.5"/>' +
          '<text x="' + (X(S.plant.lon) - rpx - 8).toFixed(1) + '" y="' + (Y(S.plant.lat) - 14).toFixed(1) + '" font-size="13" font-weight="600" fill="#1c1d1f" text-anchor="end">Plant (0.5 km geofence)</text>' +
          '<rect x="' + (X(S.weighbridge.lon) - 7).toFixed(1) + '" y="' + (Y(S.weighbridge.lat) - 7).toFixed(1) + '" width="14" height="14" fill="#23262c"/><text x="' + (X(S.weighbridge.lon) + 12).toFixed(1) + '" y="' + (Y(S.weighbridge.lat) + 4).toFixed(1) + '" font-size="13" font-weight="600">Weighbridge</text>' +
          S.pits.map(function (p) { return '<rect x="' + (X(p.lon) - 6).toFixed(1) + '" y="' + (Y(p.lat) - 6).toFixed(1) + '" width="12" height="12" fill="#8a929c"/><text x="' + (X(p.lon) + 10).toFixed(1) + '" y="' + (Y(p.lat) + 4).toFixed(1) + '" font-size="12" fill="#3c4043">' + esc(p.name) + '</text>'; }).join('') +
          '<polyline points="' + line + '" fill="none" stroke="#b4540a" stroke-width="3" stroke-linejoin="round"/>' +
          t.pings.map(function (p) { return '<circle cx="' + X(p.lon).toFixed(1) + '" cy="' + Y(p.lat).toFixed(1) + '" r="4" fill="#b4540a"/>'; }).join('') +
          (t.pings.length ? '<circle cx="' + X(t.pings[t.pings.length - 1].lon).toFixed(1) + '" cy="' + Y(t.pings[t.pings.length - 1].lat).toFixed(1) + '" r="10" fill="none" stroke="' + (arrived ? '#2f6f4f' : '#b42318') + '" stroke-width="3"/>' : '') +
          '<text x="14" y="' + (H - 14).toFixed(0) + '" font-size="12" fill="#5f6368">Schematic, not to scale. Each dot is one GPS ping; the ring marks the last ping.</text></svg>';
        document.getElementById('map').innerHTML = svg;
        document.getElementById('info').innerHTML = '<h2>Trip result</h2><div style="margin:8px 0 12px">' + (arrived ? '<span class="pill good">Arrived at plant</span>' : '<span class="pill high">Did not reach the plant</span>') + '</div>' +
          '<div class="box">' + (arrived ? 'The last GPS ping is within the plant geofence and a plant receipt exists.' : 'The last GPS ping is <b>' + fmt(l.km, 1) + ' km</b> from the plant and there is no plant receipt for this load.') + '</div>' +
          '<div class="grid4" style="margin-top:14px;grid-template-columns:1fr 1fr"><div class="box"><div class="sub">Load</div><b style="font-size:18px">' + fmt(l.wb, 1) + ' t</b></div><div class="box"><div class="sub">Truck</div><b style="font-size:18px">' + esc(l.plate) + '</b></div></div>' +
          '<h3 style="margin:18px 0 10px;font-size:13px">GPS pings</h3>' + t.pings.map(function (p, idx) {
            var d = km(p.lat, p.lon, S.plant.lat, S.plant.lon);
            return '<div class="tl"><div class="dot ' + (idx === t.pings.length - 1 ? (arrived ? 'ok' : 'bad') : '') + '"></div><div class="t">' + esc(p.t.slice(11)) + '</div><div class="r">' + fmt(d, 1) + ' km</div></div>';
          }).join('');
      }
      layout(head('Trips and geofences', 'Trips rebuilt from GPS pings, checked against the plant geofence') +
        '<div class="row" style="align-items:flex-end"><div style="flex:1 1 320px"><label for="trip">Trip</label><select id="trip" style="width:100%">' +
        D.trips.map(function (t, i) { var l = D.loads.filter(function (x) { return x.id === t.load; })[0]; return '<option value="' + i + '">' + esc(t.load) + ' &middot; ' + esc(l.plate) + (l.reached ? ' (arrived)' : ' (did not arrive)') + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="row"><section class="card" style="flex:3 1 520px" id="map"></section><section class="card" style="flex:2 1 320px" id="info"></section></div>');
      document.getElementById('trip').onchange = function (e) { state.i = +e.target.value; draw(); };
      draw();
    },

    pipeline: function () {
      var c = D.counts, q = D.quality;
      function sum(prefix) { return Object.keys(c).filter(function (k) { return k.indexOf(prefix) === 0 && k !== 'cleaned.duplicate_tickets'; }).reduce(function (a, k) { return a + c[k]; }, 0); }
      var noRec = D.loads.filter(function (l) { return !l.has_receipt; }).length;
      layout(head('Data pipeline health', 'Row counts through each layer, plus what the cleaning step fixed') +
        '<div class="grid4">' + kpi('Raw rows loaded', fmt(sum('raw.'), 0), 'Five source files, as received') +
        kpi('Duplicates removed', fmt(q.duplicates, 0), 'Same truck, weights and time window') +
        kpi('Plates corrected', fmt(q.plates_fixed, 0), fmt(q.unmatched, 0) + ' could not be matched') +
        kpi('Late tickets', fmt(q.late, 0), 'Received over 2 h after weighing') + '</div>' +
        '<section class="card"><h2>Layers</h2><div class="note">Raw is untouched; cleaned fixes types and entities; gold is the star schema</div><div class="row">' +
        [['Raw', sum('raw.'), 'All columns as text', '#efe9e0'], ['Cleaned', sum('cleaned.'), 'Typed, deduplicated, plates resolved', '#f6e3cc'], ['Gold', c['gold.fact_load'], 'loads in fact_load, plus ' + c['gold.fact_anomaly'] + ' anomalies', '#f0c999']]
          .map(function (x) { return '<div style="flex:1 1 200px;border-radius:10px;padding:14px 16px;background:' + x[3] + '"><div class="sub" style="font-weight:600;color:#3c4043">' + x[0] + '</div><div style="font-size:24px;font-weight:600">' + fmt(x[1], 0) + '</div><div class="sub" style="color:#3c4043">' + x[2] + '</div></div>'; }).join('') + '</div></section>' +
        '<div class="row"><section class="card" style="flex:3 1 480px"><h2>Sources</h2><div class="table"><table><thead><tr><th>Source</th><th>Type</th><th class="r">Rows</th><th>From</th><th>To</th></tr></thead><tbody>' +
        D.sources.map(function (s) { return '<tr><td><b>' + esc(s.name) + '</b></td><td>' + esc(s.kind) + '</td><td class="r">' + fmt(s.rows, 0) + '</td><td>' + esc(s.first) + '</td><td>' + esc(s.last) + '</td></tr>'; }).join('') + '</tbody></table></div></section>' +
        '<section class="card" style="flex:2 1 300px"><h2>Cleaning results</h2><div class="note">From the cleaning step</div>' +
        [['Duplicate tickets removed', q.duplicates], ['Plate numbers corrected', q.plates_fixed], ['Plates unmatched', q.unmatched], ['Late tickets flagged', q.late], ['Loads without a plant receipt', noRec]]
          .map(function (x) { return '<div class="tl" style="grid-template-columns:minmax(0,1fr) auto;padding-bottom:8px"><div class="t">' + x[0] + '</div><div class="r">' + fmt(x[1], 0) + '</div></div>'; }).join('') + '</section></div>' +
        '<section class="card"><h2>All tables</h2><div class="table"><table><thead><tr><th>Table</th><th class="r">Rows</th></tr></thead><tbody>' +
        Object.keys(c).map(function (k) { return '<tr><td>' + esc(k) + '</td><td class="r">' + fmt(c[k], 0) + '</td></tr>'; }).join('') + '</tbody></table></div></section>');
    },

    report: function () {
      var r = D.report, d = r.day;
      document.body.style.background = '#d9d1c4';
      app.innerHTML = '<div class="phone"><header><div class="av">M</div><div><div style="font-size:15px;font-weight:600">Mine-to-Market</div><div style="font-size:12px;color:#c9ccd2">Daily summary &middot; ' + esc(D.meta.site_name.replace(' (synthetic data)', '')) + '</div></div></header>' +
        '<div class="body"><div class="chip">' + esc(d.weekday) + ' ' + esc(d.date) + '</div><div class="bubble"><b>Reconciliation for ' + esc(d.date) + '</b>' +
        [['Loads weighed', fmt(d.loads, 0)], ['Weighbridge', fmt(d.weighbridge_t) + ' t'], ['Received at plant', fmt(d.plant_t) + ' t'], ['Variance', fmt(d.variance_t) + ' t (' + fmt(d.variance_pct, 2) + '%)'], ['Loads without receipt', fmt(d.no_receipt, 0)], ['Exceptions', fmt(r.exceptions_that_day, 0)]]
          .map(function (x) { return '<div class="kv"><span>' + x[0] + '</span><b style="display:inline">' + x[1] + '</b></div>'; }).join('') + '</div>' +
        (r.top ? '<div class="bubble"><b>Top exception</b>' + esc(r.top.plate) + ': ' + esc(label(r.top.type)) + ' (' + esc(r.top.detail) + ').</div>' : '<div class="bubble">No exceptions on this day.</div>') +
        '<div class="sub" style="text-align:center;margin-top:8px">Layout preview. Sending by WhatsApp is not built yet.</div></div></div>';
    }
  };

  if (!D) { app.innerHTML = '<div class="empty">data.js not found. Run <code>python export_dashboard_data.py</code> in this folder, then refresh.</div>'; return; }
  pages[page]();
})();
