/* Sales360 CRM — frontend. Vanilla JS, tanpa framework.
 * Semua panggilan ke GAS: POST text/plain (tanpa preflight CORS). */
(function () {
  'use strict';

  var CFG = window.CONFIG || {};
  var ROLE_EXEC = 'Sales Executive';
  var JENIS = ['Kunjungan', 'Meeting', 'Tender', 'Follow-up'];
  var STATUS_TENDER = ['Menunggu', 'Diajukan', 'Menang', 'Kalah'];
  var KANAL = ['Telepon', 'WhatsApp', 'Email', 'Tatap muka'];
  var NAV_DARI = { dashboard: 'dashboard', agenda: 'agenda', checkin: 'agenda', customer: 'customer', tender: 'tender', followup: 'more', more: 'more' };
  var JUDUL = { dashboard: 'Dashboard', agenda: 'Agenda', checkin: 'Check-in', customer: 'Customer', tender: 'Tender', followup: 'Follow-up', more: 'Lainnya' };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var hariIni = function () { return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }); };
  var geserHari = function (ymd, n) {
    var t = new Date(ymd + 'T00:00:00+07:00').getTime() + n * 864e5;
    return new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
  };
  var tglPendek = function (s) { var p = String(s || '').slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] : '-'; };
  var jamSaja = function (s) { return s && s.length >= 16 ? s.slice(11, 16) : ''; };
  var rupiah = function (n) {
    n = Number(n) || 0;
    if (n >= 1e9) return 'Rp ' + (n / 1e9).toFixed(2).replace('.', ',') + ' M';
    if (n >= 1e6) return 'Rp ' + Math.round(n / 1e6) + ' Jt';
    return 'Rp ' + n.toLocaleString('id-ID');
  };
  var haversine = function (a, b, c, d) {
    var R = 6371000, t = Math.PI / 180;
    var dA = (c - a) * t, dB = (d - b) * t;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a * t) * Math.cos(c * t) * Math.sin(dB / 2) * Math.sin(dB / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  var view = function () { return $('#view'); };

  /* ---------- State ---------- */
  var S = {
    token: sessionStorage.getItem('s360_token') || '',
    me: JSON.parse(sessionStorage.getItem('s360_me') || 'null'),
    period: 'month',
    tStatus: 'Semua',
    theme: localStorage.getItem('s360_theme') || 'dark',
    ck: null
  };

  /* ---------- Toast & error ---------- */
  function toast(msg, bad) {
    var t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add('hide'); setTimeout(function () { t.remove(); }, 300); }, 2400);
  }

  function galat(code, msg) { var e = new Error(msg); e.code = code; return e; }

  /* ---------- API ---------- */
  var API = {
    call: function (action, payload) {
      return fetch(CFG.GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, token: S.token, payload: payload || {} })
      }).then(function (r) { return r.text(); }, function () {
        throw galat('JARINGAN', 'Tidak dapat terhubung ke server.');
      }).then(function (t) {
        var res;
        try { res = JSON.parse(t); } catch (e) { throw galat('SERVER', 'Respons server tidak valid. Periksa URL server.'); }
        if (!res.ok) {
          if (res.error && res.error.code === 'AUTH_REQUIRED' && action !== 'auth.login') logout(true);
          throw galat(res.error && res.error.code, res.error ? res.error.message : 'Gagal.');
        }
        return res.data;
      });
    }
  };

  /* Cache data singkat: 30 detik. Tulis selalu menghapus cache. */
  var Q = {
    c: {},
    peek: function (action, payload) { var h = this.c[action + JSON.stringify(payload || {})]; return h ? h.d : null; },
    get: function (action, payload) {
      var key = action + JSON.stringify(payload || {}), h = this.c[key];
      if (h && Date.now() - h.t < 30000) return Promise.resolve(h.d);
      var self = this;
      return API.call(action, payload).then(function (d) { self.c[key] = { d: d, t: Date.now() }; return d; });
    },
    clear: function () { this.c = {}; }
  };

  /* ---------- Shell & navigasi ---------- */
  function setAktifNav(base) {
    var dari = NAV_DARI[base] || 'dashboard';
    Array.prototype.forEach.call(document.querySelectorAll('#bnav a'), function (a) {
      a.classList.toggle('active', a.getAttribute('data-nav') === dari);
    });
    $('#pageTitle').textContent = JUDUL[base] || 'Sales360';
  }

  function renderHeader() {
    var inisial = (S.me && S.me.nama ? S.me.nama : '?').split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    $('#avatar').textContent = inisial;
  }

  function setTema(t) {
    S.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('s360_theme', t);
  }

  function route() {
    var auth = !!S.token;
    document.body.classList.toggle('auth-out', !auth);
    if (!auth) return viewLogin();
    var p = (location.hash || '#/dashboard').replace(/^#\/?/, '').split('/');
    var base = p[0] || 'dashboard';
    var key = base + (p[1] === 'baru' ? '/baru' : '');
    var fn = R[key] || R[base] || R.dashboard;
    setAktifNav(base);
    renderHeader();
    fn(base === 'checkin' ? p[1] : null);
    setTimeout(function () { ['customer.list', 'tender.list', 'followup.list'].forEach(function (a) { Q.get(a, {}).catch(function () { }); }); }, 800);
  }

  function logout(diam) {
    S.token = ''; S.me = null; Q.clear();
    sessionStorage.removeItem('s360_token');
    sessionStorage.removeItem('s360_me');
    if (diam) toast('Sesi berakhir. Silakan masuk kembali.', true);
    history.replaceState(null, '', location.pathname + location.search);
    route();
  }

  /* ---------- Login ---------- */
  function viewLogin() {
    $('#pageTitle').textContent = 'Masuk';
    view().innerHTML =
      '<section class="login card">' +
      '<div class="logo-lg" aria-hidden="true">' + ICON.grafik + '</div>' +
      '<h1>Sales360 CRM</h1>' +
      '<p class="muted">Masuk dengan akun Google perusahaan Anda.</p>' +
      '<div id="gbtn" class="gbtn"></div>' +
      '<p class="err" id="loginErr" role="alert"></p>' +
      '</section>';
    tungguGis(function () {
      google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: onCredential });
      google.accounts.id.renderButton($('#gbtn'), { theme: S.theme === 'light' ? 'outline' : 'filled_black', size: 'large', text: 'signin_with', shape: 'pill', width: 280 });
    });
  }

  function tungguGis(cb, n) {
    n = n || 0;
    if (window.google && google.accounts && google.accounts.id) return cb();
    if (n > 50) { var e = $('#loginErr'); if (e) e.textContent = 'Layanan login Google tidak dapat dimuat. Periksa koneksi.'; return; }
    setTimeout(function () { tungguGis(cb, n + 1); }, 200);
  }

  function onCredential(resp) {
    var e = $('#loginErr');
    if (e) e.textContent = 'Memeriksa akun…';
    API.call('auth.login', { credential: resp.credential }).then(function (d) {
      S.token = d.token; S.me = d.me;
      sessionStorage.setItem('s360_token', d.token);
      sessionStorage.setItem('s360_me', JSON.stringify(d.me));
      history.replaceState(null, '', '#/dashboard');
      route();
    }).catch(function (er) {
      var el = $('#loginErr');
      if (el) el.textContent = er.message;
    });
  }

  /* ---------- Ikon (SVG garis, Lucide-like) ---------- */
  var ICON = {
    grafik: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>',
    dash: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    agenda: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    customer: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/></svg>',
    tender: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
    more: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>'
  };

  /* ---------- Grafik SVG ---------- */
  function donutSvg(segs, total) {
    var R = 40, C = 2 * Math.PI * R, acc = 0, out = '';
    out += '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="var(--border)" stroke-width="14"/>';
    if (total > 0) {
      segs.forEach(function (s) {
        if (!s.v) return;
        var dash = s.v / total * C;
        out += '<circle cx="50" cy="50" r="' + R + '" fill="none" stroke="' + s.c + '" stroke-width="14" stroke-dasharray="' + dash.toFixed(2) + ' ' + C.toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '" transform="rotate(-90 50 50)"/>';
        acc += dash;
      });
    }
    return '<svg viewBox="0 0 100 100" class="donut" role="img" aria-label="Diagram status kunjungan">' + out + '</svg>';
  }

  function lineSvg(labels, vals) {
    var W = 300, H = 120, P = 22, n = vals.length, max = Math.max.apply(null, vals.concat([1]));
    var pts = vals.map(function (v, i) {
      var x = n > 1 ? P + i * (W - 2 * P) / (n - 1) : W / 2;
      var y = H - P - v / max * (H - 2 * P);
      return [x, y];
    });
    var line = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var area = P + ',' + (H - P) + ' ' + line + ' ' + (pts.length ? pts[pts.length - 1][0] : P) + ',' + (H - P);
    var step = Math.ceil(n / 6);
    var lbl = labels.map(function (l, i) {
      if (i % step !== 0 && i !== n - 1) return '';
      var x = n > 1 ? P + i * (W - 2 * P) / (n - 1) : W / 2;
      return '<text x="' + x.toFixed(1) + '" y="' + (H - 4) + '" text-anchor="middle" class="axis">' + esc(l) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="line" role="img" aria-label="Tren kunjungan">' +
      '<polygon points="' + area + '" fill="var(--accent-soft)"/>' +
      '<polyline points="' + line + '" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>' +
      pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="var(--accent)"/>'; }).join('') +
      lbl + '</svg>';
  }

  function gaugeSvg(pct) {
    var v = pct == null ? 0 : pct;
    return '<svg viewBox="0 0 120 72" class="gauge" role="img" aria-label="Ketepatan follow-up ' + v + ' persen">' +
      '<path d="M10 62 A50 50 0 0 1 110 62" fill="none" stroke="var(--border)" stroke-width="12" stroke-linecap="round" pathLength="100"/>' +
      '<path d="M10 62 A50 50 0 0 1 110 62" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" pathLength="100" stroke-dasharray="' + v + ' 100"/>' +
      '</svg>';
  }

  /* ---------- Dashboard ---------- */
  function viewDashboard() {
    view().innerHTML =
      '<div class="greet"><p class="muted">Selamat datang, ' + esc((S.me.nama || '').split(' ')[0]) + '</p>' +
      '<div class="row between"><h2>Sales Performance</h2><span class="chip">' + esc(S.me.role) + '</span></div></div>' +
      '<div class="seg" role="tablist">' +
      ['week', 'month', 'quarter'].map(function (k) {
        var lbl = { week: 'Minggu', month: 'Bulan', quarter: 'Kuartal' }[k];
        return '<button role="tab" data-p="' + k + '" class="' + (S.period === k ? 'on' : '') + '">' + lbl + '</button>';
      }).join('') + '</div>' +
      '<div id="dash">' + skeleton(4) + '</div>';
    Array.prototype.forEach.call(document.querySelectorAll('.seg [data-p]'), function (b) {
      b.onclick = function () { S.period = b.getAttribute('data-p'); viewDashboard(); };
    });
    var pl = { period: S.period };
    var c = Q.peek('dash.data', pl);
    if (c) drawDash(c);
    Q.get('dash.data', pl).then(drawDash).catch(function (e) { toast(e.message, true); });
  }

  function drawDash(d) {
    var k = d.kpi, st = d.status, total = st.selesai + st.terjadwal + st.terlambat + st.batal;
    var tiles = [
      { l: 'Total kunjungan', v: k.totalKunjungan },
      { l: 'Selesai', v: k.selesai, c: 'ok' },
      { l: 'Meeting', v: k.meetings },
      { l: 'Tender aktif', v: k.tenderAktif },
      { l: 'Nilai pipeline', v: rupiah(k.pipeline), wide: true },
      { l: 'Follow-up terlambat', v: k.overdue, c: 'bad' }
    ];
    var pctSelesai = total ? Math.round(st.selesai / total * 100) : 0;
    var t = d.target, maxT = t.length ? t : [];
    var tgtHtml = maxT.length ? maxT.map(function (x) {
      var pc = x.target > 0 ? Math.min(100, Math.round(x.actual / x.target * 100)) : (x.actual ? 100 : 0);
      return '<div class="tgt"><div class="row between"><span>' + esc(x.nama) + '</span><span class="num">' + x.actual + ' / ' + x.target + '</span></div>' +
        '<div class="bar"><i style="width:' + pc + '%"></i></div></div>';
    }).join('') : '<p class="muted">Belum ada data target untuk periode ini.</p>';
    var tend = d.tender;
    var bars = [
      { l: 'Diajukan', v: tend.diajukan, c: 'var(--info)' },
      { l: 'Menang', v: tend.menang, c: 'var(--success)' },
      { l: 'Menunggu', v: tend.menunggu, c: 'var(--warning)' },
      { l: 'Kalah', v: tend.kalah, c: 'var(--danger)' }
    ];
    $('#dash').innerHTML =
      '<div class="tiles">' + tiles.map(function (x) {
        return '<div class="card tile' + (x.wide ? ' wide' : '') + '"><span class="lbl">' + esc(x.l) + '</span>' +
          '<span class="big ' + (x.c || '') + '">' + esc(x.v) + '</span></div>';
      }).join('') + '</div>' +
      '<div class="card"><div class="row between"><h3>Status kunjungan</h3><span class="muted">' + total + ' total</span></div>' +
      '<div class="donut-wrap">' + donutSvg([
        { v: st.selesai, c: '#22C55E' }, { v: st.terjadwal, c: '#3B82F6' },
        { v: st.terlambat, c: '#F59E0B' }, { v: st.batal, c: '#EF4444' }
      ], total) + '<div class="donut-c"><b>' + pctSelesai + '%</b><span class="muted">Selesai</span></div></div>' +
      '<ul class="legend"><li><i style="background:#22C55E"></i>' + st.selesai + ' Selesai</li>' +
      '<li><i style="background:#3B82F6"></i>' + st.terjadwal + ' Terjadwal</li>' +
      '<li><i style="background:#F59E0B"></i>' + st.terlambat + ' Terlambat</li>' +
      '<li><i style="background:#EF4444"></i>' + st.batal + ' Dibatalkan</li></ul></div>' +
      '<div class="card"><div class="row between"><h3>Tren kunjungan</h3><span class="muted">selesai</span></div>' +
      lineSvg(d.tren.labels, d.tren.values) + '</div>' +
      '<div class="card"><div class="row between"><h3>Realisasi vs target</h3><span class="muted">kunjungan</span></div>' + tgtHtml + '</div>' +
      '<div class="card"><div class="row between"><h3>Ketepatan follow-up</h3><span class="muted">tepat waktu</span></div>' +
      '<div class="gauge-wrap">' + gaugeSvg(d.ketepatan.pct) + '<div class="gauge-c"><b>' + (d.ketepatan.pct == null ? '-' : d.ketepatan.pct + '%') + '</b>' +
      '<span class="muted">' + d.ketepatan.tepat + ' dari ' + d.ketepatan.total + '</span></div></div></div>' +
      '<div class="card"><div class="row between"><h3>Status tender</h3><span class="muted">' + tend.total + ' tender</span></div>' +
      bars.map(function (b) {
        return '<div class="tgt"><div class="row between"><span>' + b.l + '</span><span class="num">' + b.v + '%</span></div>' +
          '<div class="bar"><i style="width:' + b.v + '%;background:' + b.c + '"></i></div></div>';
      }).join('') + '</div>';
  }

  function skeleton(n) {
    var h = '';
    for (var i = 0; i < n; i++) h += '<div class="card sk"></div>';
    return h;
  }

  /* ---------- Agenda ---------- */
  function viewAgenda() {
    var hari = hariIni(), sampai = geserHari(hari, 6);
    var pl = { from: hari, to: sampai };
    view().innerHTML =
      '<div class="row between"><h2>Agenda</h2><a class="btn primary sm" href="#/agenda/baru">+ Agenda</a></div>' +
      '<p class="muted">7 hari ke depan</p><div id="agList">' + skeleton(3) + '</div>';
    var c = Q.peek('agenda.list', pl);
    if (c) drawAgenda(c);
    Q.get('agenda.list', pl).then(drawAgenda).catch(function (e) { toast(e.message, true); });
  }

  function drawAgenda(list) {
    var el = $('#agList');
    if (!el) return;
    if (!list.length) {
      el.innerHTML = '<div class="card empty"><p>Belum ada agenda dalam 7 hari ke depan.</p><a class="btn primary" href="#/agenda/baru">Tambah agenda</a></div>';
      return;
    }
    var grup = {};
    list.forEach(function (a) { var t = a.jadwal.slice(0, 10); (grup[t] = grup[t] || []).push(a); });
    el.innerHTML = Object.keys(grup).sort().map(function (t) {
      return '<h3 class="day">' + (t === hariIni() ? 'Hari ini · ' : '') + tglPendek(t) + '</h3>' +
        grup[t].map(function (a) {
          var can = a.jenis === 'Kunjungan' && a.status === 'Terjadwal';
          return '<div class="card item">' +
            '<div class="row between"><span class="time num">' + jamSaja(a.jadwal) + '</span>' + badgeStatus(a.status) + '</div>' +
            '<h4>' + esc(a.customer_nama) + '</h4>' +
            '<p class="muted small">' + esc(a.jenis) + (S.me.role !== ROLE_EXEC ? ' · ' + esc(a.sales_nama) : '') + '</p>' +
            (can ? '<a class="btn primary sm block" href="#/checkin/' + esc(a.id) + '">Check in</a>' : '') +
            '</div>';
        }).join('');
    }).join('');
  }

  function badgeStatus(s) {
    var k = { 'Selesai': 'completed', 'Terjadwal': 'scheduled', 'Dibatalkan': 'cancelled', 'Menunggu': 'draft', 'Diajukan': 'scheduled', 'Menang': 'completed', 'Kalah': 'cancelled' }[s] || 'draft';
    return '<span class="badge b-' + k + '">' + esc(s) + '</span>';
  }

  /* ---------- Check-in ---------- */
  function viewCheckin(agendaId) {
    view().innerHTML = skeleton(2);
    Q.get('agenda.get', { id: agendaId }).then(function (a) {
      if (a.status === 'Selesai') { toast('Kunjungan ini sudah di check-in'); location.hash = '#/agenda'; return; }
      S.ck = { agenda: a, lat: '', lng: '', foto: '' };
      view().innerHTML =
        '<section class="card ck">' +
        '<p class="muted">Check-in kunjungan</p><h2>' + esc(a.customer_nama) + '</h2>' +
        '<p class="muted small">' + esc(a.customer_alamat || 'Alamat belum diisi') + '</p>' +
        '<div class="ck-step"><b>1. Lokasi</b><span id="gpsTxt" class="muted small">Belum diambil</span>' +
        '<button class="btn sm" id="btnGps" type="button">Ambil lokasi</button></div>' +
        '<div class="ck-step"><b>2. Foto lokasi (wajib)</b>' +
        '<label class="btn sm" for="fotoIn">Ambil foto</label>' +
        '<input id="fotoIn" type="file" accept="image/*" capture="environment" hidden>' +
        '<img id="fotoPrev" class="prev" alt="Pratinjau foto" hidden></div>' +
        '<div class="field"><label for="hasil">3. Hasil kunjungan</label>' +
        '<textarea id="hasil" rows="4" placeholder="Ringkasan hasil kunjungan"></textarea></div>' +
        '<div class="form-actions"><a class="btn ghost" href="#/agenda">Batal</a>' +
        '<button class="btn primary" id="btnCk" type="button">Check in</button></div></section>';

      $('#btnGps').onclick = function () {
        if (!navigator.geolocation) { toast('Perangkat tidak mendukung lokasi.', true); return; }
        $('#gpsTxt').textContent = 'Mengambil lokasi…';
        navigator.geolocation.getCurrentPosition(function (p) {
          S.ck.lat = p.coords.latitude; S.ck.lng = p.coords.longitude;
          var txt = S.ck.lat.toFixed(5) + ', ' + S.ck.lng.toFixed(5);
          if (a.customer_lat !== '' && a.customer_lat != null) {
            var m = Math.round(haversine(S.ck.lat, S.ck.lng, Number(a.customer_lat), Number(a.customer_lng)));
            txt += ' · ≈ ' + m + ' m dari customer';
          }
          $('#gpsTxt').textContent = txt;
        }, function () {
          $('#gpsTxt').textContent = 'Lokasi tidak tersedia. Izinkan akses lokasi di browser.';
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
      };

      $('#fotoIn').onchange = function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        kompres(f, 900, function (url) {
          S.ck.foto = url;
          var img = $('#fotoPrev');
          img.src = url; img.hidden = false;
        });
      };

      $('#btnCk').onclick = function () {
        if (!S.ck.foto) { toast('Foto kunjungan wajib diambil.', true); return; }
        var btn = $('#btnCk');
        btn.disabled = true; btn.textContent = 'Menyimpan…';
        API.call('visit.checkin', {
          agenda_id: a.id, lat: S.ck.lat, lng: S.ck.lng, foto: S.ck.foto, hasil: $('#hasil').value.trim()
        }).then(function (r) {
          Q.clear();
          var msg = r.status_verifikasi === 'Terverifikasi' ? 'Check-in terverifikasi' :
            r.status_verifikasi === 'Perlu verifikasi' ? 'Tersimpan. Lokasi di luar radius, menunggu verifikasi Supervisor.' :
            'Check-in tersimpan tanpa koordinat';
          toast(msg, r.status_verifikasi === 'Perlu verifikasi');
          location.hash = '#/agenda';
        }).catch(function (e) {
          toast(e.message, true);
          btn.disabled = false; btn.textContent = 'Check in';
        });
      };
    }).catch(function (e) {
      view().innerHTML = '<div class="card empty"><p>' + esc(e.message) + '</p><a class="btn" href="#/agenda">Kembali ke agenda</a></div>';
    });
  }

  function kompres(file, maks, cb) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(1, maks / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      cb(c.toDataURL('image/jpeg', 0.7));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  /* ---------- Customer ---------- */
  function viewCustomer() {
    view().innerHTML =
      '<div class="row between"><h2>Customer</h2><a class="btn primary sm" href="#/customer/baru">+ Customer</a></div>' +
      '<input class="search" id="cari" type="search" placeholder="Cari perusahaan, PIC, alamat" aria-label="Cari customer">' +
      '<div id="cuList">' + skeleton(3) + '</div>';
    var data = [];
    function gambar() {
      var q = ($('#cari').value || '').toLowerCase();
      var hasil = data.filter(function (c) {
        return !q || (c.nama_perusahaan + ' ' + c.pic + ' ' + c.alamat).toLowerCase().indexOf(q) > -1;
      });
      $('#cuList').innerHTML = hasil.length ? hasil.map(function (c) {
        return '<div class="card item"><h4>' + esc(c.nama_perusahaan) + '</h4>' +
          '<p class="muted small">PIC: ' + esc(c.pic || '-') + ' · ' + esc(c.kontak || '-') + '</p>' +
          '<p class="muted small">' + esc(c.alamat || 'Alamat belum diisi') + '</p>' +
          (c.lat === '' ? '<span class="badge b-draft">Tanpa lokasi</span>' : '') + '</div>';
      }).join('') : '<div class="card empty"><p>Tidak ada customer yang cocok.</p></div>';
    }
    var c = Q.peek('customer.list', {});
    if (c) { data = c; gambar(); }
    Q.get('customer.list', {}).then(function (d) { data = d; gambar(); }).catch(function (e) { toast(e.message, true); });
    $('#cari').oninput = gambar;
  }

  /* ---------- Tender ---------- */
  function viewTender() {
    var filterHtml = ['Semua'].concat(STATUS_TENDER).map(function (s) {
      return '<button data-s="' + s + '" class="' + (S.tStatus === s ? 'on' : '') + '">' + s + '</button>';
    }).join('');
    view().innerHTML =
      '<div class="row between"><h2>Tender</h2><a class="btn primary sm" href="#/tender/baru">+ Tender</a></div>' +
      '<div class="seg scroll" id="tFilter">' + filterHtml + '</div><div id="tList">' + skeleton(3) + '</div>';
    Array.prototype.forEach.call(document.querySelectorAll('#tFilter button'), function (b) {
      b.onclick = function () { S.tStatus = b.getAttribute('data-s'); viewTender(); };
    });
    var c = Q.peek('tender.list', {});
    if (c) drawTender(c);
    Q.get('tender.list', {}).then(drawTender).catch(function (e) { toast(e.message, true); });
  }

  function drawTender(list) {
    var el = $('#tList');
    if (!el) return;
    var now = Date.now();
    var hasil = list.filter(function (t) { return S.tStatus === 'Semua' || t.status === S.tStatus; });
    if (!hasil.length) { el.innerHTML = '<div class="card empty"><p>Belum ada tender pada status ini.</p></div>'; return; }
    el.innerHTML = hasil.map(function (t) {
      var dl = new Date(t.deadline_submit.replace(' ', 'T') + '+07:00').getTime();
      var dekat = (t.status === 'Menunggu' || t.status === 'Diajukan') && dl - now < 3 * 864e5 && dl >= now - 864e5;
      return '<div class="card item">' +
        '<div class="row between"><span class="mono small">' + esc(t.nomor_tender) + '</span>' + badgeStatus(t.status) + '</div>' +
        '<h4>' + esc(t.customer_nama) + '</h4>' +
        '<div class="row between small"><span class="muted">Nilai ' + rupiah(t.nilai_estimasi) + '</span>' +
        '<span class="' + (dekat ? 'due-soon' : 'muted') + '">Deadline ' + tglPendek(t.deadline_submit) + '</span></div></div>';
    }).join('');
  }

  /* ---------- Follow-up ---------- */
  function viewFollowup() {
    view().innerHTML = '<div class="row between"><h2>Follow-up</h2><a class="btn primary sm" href="#/followup/baru">+ Follow-up</a></div><div id="fList">' + skeleton(3) + '</div>';
    var c = Q.peek('followup.list', {});
    if (c) drawFollowup(c);
    Q.get('followup.list', {}).then(drawFollowup).catch(function (e) { toast(e.message, true); });
  }

  function drawFollowup(list) {
    var el = $('#fList');
    if (!el) return;
    var hari = hariIni();
    var terbuka = list.filter(function (f) { return f.status === 'Terjadwal'; });
    if (!terbuka.length) { el.innerHTML = '<div class="card empty"><p>Tidak ada follow-up yang terbuka.</p></div>'; return; }
    el.innerHTML = terbuka.map(function (f) {
      var late = f.jatuh_tempo.slice(0, 10) < hari;
      return '<div class="card item' + (late ? ' late' : '') + '">' +
        '<div class="row between"><span class="small ' + (late ? 'due-soon' : 'muted') + '">Jatuh tempo ' + tglPendek(f.jatuh_tempo) + (late ? ' · terlambat' : '') + '</span>' +
        '<span class="small muted">' + esc(f.kanal) + '</span></div>' +
        '<h4>' + esc(f.customer_nama) + '</h4>' +
        '<p class="muted small">' + esc(f.ringkasan || '-') + '</p>' +
        '<button class="btn sm" data-done="' + esc(f.id) + '">Tandai selesai</button></div>';
    }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('[data-done]'), function (b) {
      b.onclick = function () {
        b.disabled = true;
        API.call('followup.save', { id: b.getAttribute('data-done') }).then(function () {
          Q.clear(); toast('Follow-up selesai'); viewFollowup();
        }).catch(function (e) { toast(e.message, true); b.disabled = false; });
      };
    });
  }

  /* ---------- Lainnya ---------- */
  function viewMore() {
    view().innerHTML =
      '<h2>Lainnya</h2>' +
      '<div class="card profile"><div class="avatar big">' + esc($('#avatar').textContent) + '</div>' +
      '<div><h3>' + esc(S.me.nama) + '</h3><p class="muted small">' + esc(S.me.email) + '</p><span class="chip">' + esc(S.me.role) + '</span></div></div>' +
      '<div class="card list-menu">' +
      '<a href="#/followup">Follow-up <span class="muted">›</span></a>' +
      (S.me.role === 'Super Admin' ? '<a href="#/notif">Notifikasi WA &amp; Email <span class="muted">›</span></a>' : '') +
      '<button id="mTema" class="link-btn" type="button">Tema: ' + (S.theme === 'dark' ? 'Gelap' : 'Terang') + ' <span class="muted">›</span></button>' +
      '</div>' +
      '<button class="btn danger block" id="btnKeluar" type="button">Keluar</button>';
    $('#mTema').onclick = function () { setTema(S.theme === 'dark' ? 'light' : 'dark'); viewMore(); };
    $('#btnKeluar').onclick = function () { logout(false); };
  }

  /* ---------- Form generik ---------- */
  function campo(f) {
    var id = 'f_' + f.name, v = f.value == null ? '' : f.value;
    var h = '<div class="field"><label for="' + id + '">' + esc(f.label) + '</label>';
    if (f.type === 'select') {
      h += '<select id="' + id + '" name="' + f.name + '"' + (f.req ? ' required' : '') + '>' +
        (f.kosong ? '<option value="">' + esc(f.kosong) + '</option>' : '') +
        (f.opts || []).map(function (o) {
          var val = o.v != null ? o.v : o, lbl = o.l != null ? o.l : o;
          return '<option value="' + esc(val) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(lbl) + '</option>';
        }).join('') + '</select>';
    } else if (f.type === 'textarea') {
      h += '<textarea id="' + id + '" name="' + f.name + '" rows="3">' + esc(v) + '</textarea>';
    } else {
      h += '<input id="' + id + '" name="' + f.name + '" type="' + (f.type || 'text') + '" value="' + esc(v) + '"' +
        (f.req ? ' required' : '') + (f.inputmode ? ' inputmode="' + f.inputmode + '"' : '') +
        (f.ph ? ' placeholder="' + esc(f.ph) + '"' : '') + (f.step ? ' step="' + f.step + '"' : '') + ' />';
    }
    return h + '</div>';
  }

  function formPage(o) {
    view().innerHTML =
      '<section class="card form-card"><h2>' + esc(o.judul) + '</h2>' +
      '<form id="frm" novalidate>' + o.fields.map(campo).join('') +
      '<div class="form-actions"><a class="btn ghost" href="' + esc(o.kembali) + '">Batal</a>' +
      '<button class="btn primary" type="submit">Simpan</button></div></form></section>';
    var f = $('#frm');
    if (o.siap) o.siap(f);
    f.onsubmit = function (e) {
      e.preventDefault();
      if (!f.checkValidity()) { f.reportValidity(); return; }
      var v = {};
      Array.prototype.forEach.call(f.elements, function (el) { if (el.name) v[el.name] = el.value.trim(); });
      if (o.prep) v = o.prep(v);
      var btn = f.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      API.call(o.aksi, v).then(function () {
        Q.clear(); toast('Tersimpan');
        location.hash = o.kembali;
      }).catch(function (er) {
        toast(er.message, true);
        btn.disabled = false; btn.textContent = 'Simpan';
      });
    };
  }

  function opsiUser(users) {
    return users.filter(function (u) { return u.role !== 'Direksi'; }).map(function (u) { return { v: u.id, l: u.nama }; });
  }

  function viewAgendaBaru() {
    Promise.all([Q.get('customer.list', {}), Q.get('user.list', {})]).then(function (h) {
      formPage({
        judul: 'Agenda baru', aksi: 'agenda.save', kembali: '#/agenda',
        fields: [
          { name: 'jenis', label: 'Jenis', type: 'select', opts: JENIS, req: true, value: 'Kunjungan' },
          { name: 'customer_id', label: 'Customer', type: 'select', opts: h[0].map(function (c) { return { v: c.id, l: c.nama_perusahaan }; }), req: true, kosong: 'Pilih customer' },
          { name: 'sales_id', label: 'Sales', type: 'select', opts: opsiUser(h[1]), kosong: 'Saya sendiri' },
          { name: 'jadwal', label: 'Jadwal', type: 'datetime-local', req: true, value: hariIni() + 'T09:00' },
          { name: 'catatan', label: 'Catatan', type: 'textarea' }
        ],
        prep: function (v) {
          v.jadwal = v.jadwal.replace('T', ' ') + ':00';
          if (!v.sales_id) delete v.sales_id;
          return v;
        }
      });
    }).catch(function (e) { toast(e.message, true); });
  }

  function viewCustomerBaru() {
    Q.get('user.list', {}).then(function (users) {
      formPage({
        judul: 'Customer baru', aksi: 'customer.save', kembali: '#/customer',
        fields: [
          { name: 'nama_perusahaan', label: 'Nama perusahaan', req: true },
          { name: 'pic', label: 'PIC' },
          { name: 'kontak', label: 'Kontak', type: 'tel', inputmode: 'tel' },
          { name: 'alamat', label: 'Alamat', type: 'textarea' },
          { name: 'lat', label: 'Latitude', inputmode: 'decimal', ph: 'Opsional, untuk verifikasi GPS' },
          { name: 'lng', label: 'Longitude', inputmode: 'decimal', ph: 'Opsional, untuk verifikasi GPS' },
          { name: 'sales_id', label: 'Sales penanggung jawab', type: 'select', opts: opsiUser(users), kosong: 'Saya sendiri' }
        ],
        siap: function (f) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'btn sm block';
          b.textContent = 'Ambil lokasi saya';
          b.onclick = function () {
            navigator.geolocation.getCurrentPosition(function (p) {
              f.elements.lat.value = p.coords.latitude.toFixed(6);
              f.elements.lng.value = p.coords.longitude.toFixed(6);
            }, function () { toast('Lokasi tidak tersedia', true); }, { enableHighAccuracy: true, timeout: 15000 });
          };
          f.insertBefore(b, f.querySelector('.form-actions'));
        },
        prep: function (v) { if (!v.sales_id) delete v.sales_id; return v; }
      });
    }).catch(function (e) { toast(e.message, true); });
  }

  function viewTenderBaru() {
    Promise.all([Q.get('customer.list', {}), Q.get('user.list', {})]).then(function (h) {
      formPage({
        judul: 'Tender baru', aksi: 'tender.save', kembali: '#/tender',
        fields: [
          { name: 'nomor_tender', label: 'Nomor tender', req: true },
          { name: 'customer_id', label: 'Customer', type: 'select', opts: h[0].map(function (c) { return { v: c.id, l: c.nama_perusahaan }; }), req: true, kosong: 'Pilih customer' },
          { name: 'nilai_estimasi', label: 'Nilai estimasi (Rp)', type: 'number', inputmode: 'numeric', step: '1' },
          { name: 'deadline_submit', label: 'Deadline submit', type: 'date', req: true, value: hariIni() },
          { name: 'status', label: 'Status', type: 'select', opts: STATUS_TENDER, value: 'Menunggu' },
          { name: 'sales_id', label: 'Sales', type: 'select', opts: opsiUser(h[1]), kosong: 'Saya sendiri' }
        ],
        prep: function (v) {
          if (!v.sales_id) delete v.sales_id;
          return v;
        }
      });
    }).catch(function (e) { toast(e.message, true); });
  }

  function viewFollowupBaru() {
    Q.get('customer.list', {}).then(function (cust) {
      formPage({
        judul: 'Follow-up baru', aksi: 'followup.save', kembali: '#/followup',
        fields: [
          { name: 'customer_id', label: 'Customer', type: 'select', opts: cust.map(function (c) { return { v: c.id, l: c.nama_perusahaan }; }), req: true, kosong: 'Pilih customer' },
          { name: 'kanal', label: 'Kanal', type: 'select', opts: KANAL, value: 'Telepon' },
          { name: 'ringkasan', label: 'Ringkasan', type: 'textarea' },
          { name: 'jatuh_tempo', label: 'Jatuh tempo', type: 'date', req: true, value: hariIni() }
        ]
      });
    }).catch(function (e) { toast(e.message, true); });
  }

  /* ---------- Notifikasi WA & Email (Super Admin) ---------- */
  function viewNotif() {
    view().innerHTML = skeleton(3);
    API.call('notif.get').then(function (d) {
      var cek = function (id, label, on) { return '<label class="row"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; };
      var ev = { AGENDA_BARU: 'Agenda baru ditugaskan', PERLU_VERIFIKASI: 'Check-in perlu verifikasi', PENGINGAT: 'Pengingat harian' };
      view().innerHTML = '<h2>Notifikasi</h2><section class="card form-card">' +
        cek('nWa', 'WhatsApp aktif', d.wa === 'on') + cek('nEm', 'Email aktif', d.email === 'on') +
        campo({ name: 'token', label: 'Token Fonnte', type: 'password', ph: d.token || 'Belum diisi' }) +
        campo({ name: 'batch', label: 'Batch WA per menit', type: 'select', opts: ['10', '20', '50'], value: d.batch }) +
        Object.keys(ev).map(function (k) { return cek('e_' + k, ev[k], d.events.indexOf(k) > -1); }).join('') +
        '<button class="btn primary" id="nSimpan">Simpan</button>' +
        '<p class="muted">Antrean: ' + d.antrean.Antri + ' menunggu, ' + d.antrean.Terkirim + ' terkirim, ' + d.antrean.Gagal + ' gagal</p></section>' +
        '<section class="card form-card"><h3>Blast WhatsApp ke customer</h3>' +
        campo({ name: 'pesan', label: 'Pesan, pakai {nama} untuk sapaan', type: 'textarea' }) +
        '<button class="btn" id="nBlast">Kirim blast</button></section>' +
        '<section class="card"><h3>Kontak</h3>' + d.kontak.map(function (c) {
          return '<p>' + esc(c.nama) + ' · ' + esc(c.pic || '-') + ' · ' + (c.wa ? '+' + c.wa : '<span class="due-soon">nomor tidak valid</span>') + '</p>';
        }).join('') + '</section>';
      var gagal = function (e) { toast(e.message, true); };
      $('#nSimpan').onclick = function () {
        API.call('notif.save', { wa: $('#nWa').checked ? 'on' : 'off', email: $('#nEm').checked ? 'on' : 'off', token: $('#f_token').value, batch: $('#f_batch').value,
          events: Object.keys(ev).filter(function (k) { return $('#e_' + k).checked; }) }).then(function () { toast('Tersimpan'); viewNotif(); }, gagal);
      };
      $('#nBlast').onclick = function () {
        var b = $('#nBlast'); b.disabled = true;
        API.call('wa.blast', { pesan: $('#f_pesan').value }).then(function (r) { toast(r.jumlah + ' pesan masuk antrean'); viewNotif(); }, function (e) { b.disabled = false; gagal(e); });
      };
    }).catch(function (e) { toast(e.message, true); });
  }

  /* ---------- Registry rute ---------- */
  var R = {
    dashboard: viewDashboard,
    agenda: viewAgenda,
    'agenda/baru': viewAgendaBaru,
    checkin: viewCheckin,
    customer: viewCustomer,
    'customer/baru': viewCustomerBaru,
    tender: viewTender,
    'tender/baru': viewTenderBaru,
    followup: viewFollowup,
    'followup/baru': viewFollowupBaru,
    more: viewMore,
    notif: viewNotif
  };

  /* ---------- Boot ---------- */
  setTema(S.theme);
  window.addEventListener('hashchange', route);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () { }); });
  }
  $('#btnTema').onclick = function () { setTema(S.theme === 'dark' ? 'light' : 'dark'); route(); };
  route();
})();
