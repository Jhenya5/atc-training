/* Weather helpers for the course pages: METAR decoder (S1) and TAF block (S2, S3, CTR). */
(function () {
  var L = {
    ru: {
      btn: ['Расшифровать', 'Скрыть расшифровку'], taf: ['нет связи с сервером TAF — ', 'TAF не выпущен', 'выпущен ', ' назад'],
      kt: 'уз', mps: 'м/с', ft: 'фт', m: 'м', km: 'км', deg: '°',
      type: { METAR: 'регулярная сводка', SPECI: 'внеочередная сводка', COR: 'исправленная', AUTO: 'автоматическая' },
      st: 'аэродром ', time: function (d, h, m) { return d + '-е число, ' + h + ':' + m + ' UTC'; },
      wind: function (dir, sp, g, u) { return (dir === 'VRB' ? 'ветер переменного направления' : 'ветер с направления ' + dir + '°') + ', ' + sp + ' ' + u + (g ? ', порывы до ' + g + ' ' + u : ''); },
      calm: 'штиль', wvar: function (a, b) { return 'направление ветра меняется от ' + a + '° до ' + b + '°'; },
      cavok: 'CAVOK: видимость 10 км и более, нет значимой облачности и явлений',
      vis: function (v) { return v >= 9999 ? 'видимость 10 км и более' : 'видимость ' + v + ' м'; },
      rvr: function (rw, v, t) { return 'RVR на ВПП ' + rw + ': ' + v + ' м' + ({ U: ', растёт', D: ', падает', N: ', без изменений' }[t] || ''); },
      rvrP: 'более ', rvrM: 'менее ',
      int: { '-': 'слабый ', '+': 'сильный ', '': '' }, vc: 'в окрестностях: ',
      desc: { MI: 'поземный ', BC: 'клочьями ', PR: 'частичный ', DR: 'низовой ', BL: 'метель ', SH: 'ливневый ', TS: 'гроза ', FZ: 'переохлаждённый ' },
      ph: { DZ: 'морось', RA: 'дождь', SN: 'снег', SG: 'снежные зёрна', IC: 'ледяные иглы', PL: 'ледяной дождь', GR: 'град', GS: 'мелкий град', UP: 'неопознанные осадки', BR: 'дымка', FG: 'туман', FU: 'дым', VA: 'вулканический пепел', DU: 'пыль', SA: 'песок', HZ: 'мгла', PY: 'брызги', PO: 'пыльные вихри', SQ: 'шквал', FC: 'смерч', SS: 'песчаная буря', DS: 'пыльная буря' },
      cl: { FEW: 'малооблачно (1–2 октанта)', SCT: 'разбросанная (3–4 октанта)', BKN: 'значительная (5–7 октантов)', OVC: 'сплошная (8 октантов)' },
      clAt: function (c, h, ft, mm) { return 'облачность: ' + c + ', нижний край ' + ft + ' фт (≈' + mm + ' м)'; },
      cb: ', кучево-дождевая (CB)', tcu: ', мощно-кучевая (TCU)',
      vv: function (ft, mm) { return 'небо закрыто, вертикальная видимость ' + ft + ' фт (≈' + mm + ' м)'; },
      nsc: 'значительной облачности нет', ncd: 'облаков не обнаружено', skc: 'ясно',
      tt: function (t, d) { return 'температура ' + t + ' °C, точка росы ' + d + ' °C'; },
      q: function (v) { return 'давление QNH ' + v + ' гПа'; }, a: function (v) { return 'давление ' + v + ' дюйма рт. ст.'; },
      nosig: 'существенных изменений в ближайшие 2 часа не ожидается', nsw: 'значимые явления прекратятся',
      becmg: 'становится (постепенное изменение)', tempo: 'временами', rmk: 'примечания: ', unk: 'нет в разборе'
    },
    uz: {
      btn: ['Izohlash', 'Izohni yashirish'], taf: ['TAF serveriga ulanib bo‘lmadi — ', 'TAF chiqarilmagan', 'chiqarilgan: ', ' oldin'],
      kt: 'uzel', mps: 'm/s', ft: 'fut', m: 'm', km: 'km', deg: '°',
      type: { METAR: 'muntazam xabar', SPECI: 'navbatdan tashqari xabar', COR: 'tuzatilgan', AUTO: 'avtomatik' },
      st: 'aerodrom ', time: function (d, h, m) { return d + '-sana, ' + h + ':' + m + ' UTC'; },
      wind: function (dir, sp, g, u) { return (dir === 'VRB' ? 'shamol yo‘nalishi o‘zgaruvchan' : 'shamol ' + dir + '° dan esadi') + ', ' + sp + ' ' + u + (g ? ', shiddati ' + g + ' ' + u + ' gacha' : ''); },
      calm: 'shamol yo‘q', wvar: function (a, b) { return 'shamol yo‘nalishi ' + a + '° dan ' + b + '° gacha o‘zgaradi'; },
      cavok: 'CAVOK: ko‘rinish 10 km va undan ko‘p, muhim bulut va hodisalar yo‘q',
      vis: function (v) { return v >= 9999 ? 'ko‘rinish 10 km va undan ko‘p' : 'ko‘rinish ' + v + ' m'; },
      rvr: function (rw, v, t) { return 'UQY ' + rw + ' bo‘yicha RVR: ' + v + ' m' + ({ U: ', ortmoqda', D: ', kamaymoqda', N: ', o‘zgarmayapti' }[t] || ''); },
      rvrP: 'ko‘p: ', rvrM: 'kam: ',
      int: { '-': 'kuchsiz ', '+': 'kuchli ', '': '' }, vc: 'atrofda: ',
      desc: { MI: 'past ', BC: 'parcha-parcha ', PR: 'qisman ', DR: 'pastda uchuvchi ', BL: 'bo‘ron ', SH: 'jala ', TS: 'momaqaldiroq ', FZ: 'muzlovchi ' },
      ph: { DZ: 'mayda yomg‘ir', RA: 'yomg‘ir', SN: 'qor', SG: 'qor donalari', IC: 'muz ignalari', PL: 'muz yomg‘iri', GR: 'do‘l', GS: 'mayda do‘l', UP: 'noma’lum yog‘in', BR: 'tuman (yengil)', FG: 'tuman', FU: 'tutun', VA: 'vulqon kuli', DU: 'chang', SA: 'qum', HZ: 'xira', PY: 'purkash', PO: 'chang girdobi', SQ: 'garmsel', FC: 'bo‘ron-girdob', SS: 'qum bo‘roni', DS: 'chang bo‘roni' },
      cl: { FEW: 'kam bulut (1–2 oktant)', SCT: 'tarqoq (3–4 oktant)', BKN: 'katta qismi (5–7 oktant)', OVC: 'butun osmon (8 oktant)' },
      clAt: function (c, h, ft, mm) { return 'bulutlilik: ' + c + ', quyi chegarasi ' + ft + ' fut (≈' + mm + ' m)'; },
      cb: ', yomg‘irli to‘p-bulut (CB)', tcu: ', qudratli to‘p-bulut (TCU)',
      vv: function (ft, mm) { return 'osmon yopiq, vertikal ko‘rinish ' + ft + ' fut (≈' + mm + ' m)'; },
      nsc: 'muhim bulut yo‘q', ncd: 'bulut aniqlanmadi', skc: 'ochiq osmon',
      tt: function (t, d) { return 'harorat ' + t + ' °C, shudring nuqtasi ' + d + ' °C'; },
      q: function (v) { return 'QNH bosimi ' + v + ' gPa'; }, a: function (v) { return 'bosim ' + v + ' dyuym sim. ust.'; },
      nosig: 'yaqin 2 soatda muhim o‘zgarish kutilmaydi', nsw: 'muhim hodisalar to‘xtaydi',
      becmg: 'asta-sekin o‘zgaradi', tempo: 'vaqti-vaqti bilan', rmk: 'izoh: ', unk: 'tahlilda yo‘q'
    },
    en: {
      btn: ['Decode', 'Hide decoding'], taf: ['could not reach the TAF server — ', 'no TAF issued', 'issued ', ' ago'],
      kt: 'kt', mps: 'm/s', ft: 'ft', m: 'm', km: 'km', deg: '°',
      type: { METAR: 'routine report', SPECI: 'special report', COR: 'corrected', AUTO: 'automatic' },
      st: 'aerodrome ', time: function (d, h, m) { return 'day ' + d + ', ' + h + ':' + m + ' UTC'; },
      wind: function (dir, sp, g, u) { return (dir === 'VRB' ? 'wind variable' : 'wind from ' + dir + '°') + ', ' + sp + ' ' + u + (g ? ', gusting ' + g + ' ' + u : ''); },
      calm: 'calm', wvar: function (a, b) { return 'wind direction varies from ' + a + '° to ' + b + '°'; },
      cavok: 'CAVOK: visibility 10 km or more, no significant cloud or weather',
      vis: function (v) { return v >= 9999 ? 'visibility 10 km or more' : 'visibility ' + v + ' m'; },
      rvr: function (rw, v, t) { return 'RVR runway ' + rw + ': ' + v + ' m' + ({ U: ', increasing', D: ', decreasing', N: ', no change' }[t] || ''); },
      rvrP: 'more than ', rvrM: 'less than ',
      int: { '-': 'light ', '+': 'heavy ', '': '' }, vc: 'in the vicinity: ',
      desc: { MI: 'shallow ', BC: 'patches of ', PR: 'partial ', DR: 'low drifting ', BL: 'blowing ', SH: 'showers of ', TS: 'thunderstorm with ', FZ: 'freezing ' },
      ph: { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'unknown precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PY: 'spray', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'duststorm' },
      cl: { FEW: 'few (1–2 oktas)', SCT: 'scattered (3–4 oktas)', BKN: 'broken (5–7 oktas)', OVC: 'overcast (8 oktas)' },
      clAt: function (c, h, ft, mm) { return 'cloud: ' + c + ', base ' + ft + ' ft (≈' + mm + ' m)'; },
      cb: ', cumulonimbus (CB)', tcu: ', towering cumulus (TCU)',
      vv: function (ft, mm) { return 'sky obscured, vertical visibility ' + ft + ' ft (≈' + mm + ' m)'; },
      nsc: 'no significant cloud', ncd: 'no cloud detected', skc: 'sky clear',
      tt: function (t, d) { return 'temperature ' + t + ' °C, dew point ' + d + ' °C'; },
      q: function (v) { return 'QNH ' + v + ' hPa'; }, a: function (v) { return 'altimeter ' + v + ' inHg'; },
      nosig: 'no significant change expected in the next 2 hours', nsw: 'significant weather ends',
      becmg: 'becoming (gradual change)', tempo: 'temporarily', rmk: 'remarks: ', unk: 'not decoded'
    }
  };
  function lang() { var l = document.documentElement.lang || 'ru'; return L[l] ? l : 'ru'; }
  function sgn(s) { return s.charAt(0) === 'M' ? '−' + s.slice(1) : s; }

  function decodeMetar(txt) {
    var t = L[lang()], rows = [], toks = txt.trim().split(/\s+/), i, k, x, rmk = false;
    for (i = 0; i < toks.length; i++) {
      k = toks[i];
      if (rmk) { continue; }
      if (k === 'RMK') { rmk = true; rows.push([k + ' …', t.rmk + toks.slice(i + 1).join(' ')]); continue; }
      if (t.type[k]) rows.push([k, t.type[k]]);
      else if (/^[A-Z]{4}$/.test(k) && i <= 2) rows.push([k, t.st + k]);
      else if ((x = /^(\d{2})(\d{2})(\d{2})Z$/.exec(k))) rows.push([k, t.time(+x[1], x[2], x[3])]);
      else if (k === 'CAVOK') rows.push([k, t.cavok]);
      else if ((x = /^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/.exec(k))) rows.push([k, +x[2] === 0 ? t.calm : t.wind(x[1], +x[2], x[3] && +x[3], x[4] === 'KT' ? t.kt : t.mps)]);
      else if ((x = /^(\d{3})V(\d{3})$/.exec(k))) rows.push([k, t.wvar(x[1], x[2])]);
      else if (/^\d{4}$/.test(k)) rows.push([k, t.vis(+k)]);
      else if ((x = /^R(\d{2}[LCR]?)\/([PM])?(\d{4})(?:V\d{4})?([UDN])?$/.exec(k))) rows.push([k, t.rvr(x[1], (x[2] ? (x[2] === 'P' ? t.rvrP : t.rvrM) : '') + +x[3], x[4])]);
      else if ((x = /^([-+]?)(VC)?((?:MI|BC|PR|DR|BL|SH|TS|FZ)?)((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)+)$/.exec(k)) && k.length > 1) {
        var ph = x[4].match(/../g).map(function (p) { return t.ph[p]; }).join(' + ');
        rows.push([k, (x[2] ? t.vc : '') + t.int[x[1]] + (x[3] ? t.desc[x[3]] : '') + ph]);
      }
      else if (k === 'TS' || k === 'NSW') rows.push([k, k === 'NSW' ? t.nsw : t.desc.TS.trim()]);
      else if ((x = /^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)?$/.exec(k))) { var f = +x[2] * 100; rows.push([k, t.clAt(t.cl[x[1]], 0, f, Math.round(f * 0.3048 / 10) * 10) + (x[3] === 'CB' ? t.cb : x[3] === 'TCU' ? t.tcu : '')]); }
      else if ((x = /^VV(\d{3})$/.exec(k))) { var v = +x[1] * 100; rows.push([k, t.vv(v, Math.round(v * 0.3048 / 10) * 10)]); }
      else if (k === 'NSC') rows.push([k, t.nsc]);
      else if (k === 'NCD') rows.push([k, t.ncd]);
      else if (k === 'SKC' || k === 'CLR') rows.push([k, t.skc]);
      else if ((x = /^(M?\d{2})\/(M?\d{2})$/.exec(k))) rows.push([k, t.tt(sgn(x[1]), sgn(x[2]))]);
      else if ((x = /^Q(\d{4})$/.exec(k))) rows.push([k, t.q(+x[1])]);
      else if ((x = /^A(\d{2})(\d{2})$/.exec(k))) rows.push([k, t.a(x[1] + '.' + x[2])]);
      else if (k === 'NOSIG') rows.push([k, t.nosig]);
      else if (k === 'BECMG') rows.push([k, t.becmg]);
      else if (k === 'TEMPO') rows.push([k, t.tempo]);
      else rows.push([k, t.unk]);
    }
    return rows;
  }

  // METAR decode button + panel (S1). Call once after the .metar block exists.
  function metarDecoder(box, getText) {
    if (!box || box.querySelector('.dec-btn')) return;
    var btn = document.createElement('button'), pan = document.createElement('div'), open = false;
    btn.type = 'button'; btn.className = 'dec-btn'; pan.className = 'dec-pan'; pan.hidden = true;
    pan.setAttribute('aria-live', 'polite');
    box.appendChild(btn); box.appendChild(pan);
    function paint() {
      var t = L[lang()], txt = getText();
      btn.textContent = t.btn[open ? 1 : 0]; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      pan.hidden = !open || !txt;
      if (!open || !txt) return;
      pan.textContent = '';
      var tb = document.createElement('table'); tb.className = 'dec-tab';
      decodeMetar(txt).forEach(function (r) {
        var tr = document.createElement('tr'), a = document.createElement('td'), b = document.createElement('td');
        a.textContent = r[0]; b.textContent = r[1]; tr.appendChild(a); tr.appendChild(b); tb.appendChild(tr);
      });
      pan.appendChild(tb);
    }
    btn.addEventListener('click', function () { open = !open; paint(); });
    new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    var tx = box.querySelector('#metar');
    if (tx) new MutationObserver(function () { if (open) paint(); }).observe(tx, { childList: true, characterData: true, subtree: true });
    paint();
  }

  // TAF block (S2, S3, CTR).
  function tafBlock(el, age, api) {
    var last = '';
    function ago(txt) {
      var x = /\b(\d{2})(\d{2})(\d{2})Z\b/.exec(txt); if (!x) return '';
      var n = new Date(), tm = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), +x[1], +x[2], +x[3]);
      if (tm > n.getTime() + 36e5) tm = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, +x[1], +x[2], +x[3]);
      var h = Math.max(0, Math.round((n - tm) / 36e5)), w = L[lang()];
      return w.taf[2] + h + (lang() === 'ru' ? ' ч' : lang() === 'uz' ? ' soat' : ' h') + w.taf[3];
    }
    function show() { if (last) { el.textContent = last; age.textContent = ago(last); } }
    function fail() {
      if (last) return; el.textContent = L[lang()].taf[0];
      var a = document.createElement('a'); a.href = 'https://metar-taf.com/taf/UZTT'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'metar-taf.com/taf/UZTT';
      el.appendChild(a);
    }
    function load() {
      fetch(api + '/taf?icao=UZTT', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
        var t = (j.taf || '').replace(/^TAF\s+(AMD\s+|COR\s+)?/, '').replace(/\s*\n\s*/g, ' ').replace(/\s+(BECMG|TEMPO|FM\d{6}|PROB\d{2})\b/g, '\n$1').trim();
        if (!t) { last = ''; el.textContent = L[lang()].taf[1]; age.textContent = ''; return; }
        last = t; show();
      }).catch(fail);
    }
    var lk = document.createElement('a'); lk.href = 'https://metar-taf.com/taf/UZTT'; lk.target = '_blank'; lk.rel = 'noopener'; lk.textContent = 'metar-taf.com ↗'; lk.style.cssText = 'font-size:11px;margin-left:auto'; age.parentNode.appendChild(lk);
    load(); setInterval(load, 15 * 60 * 1000); setInterval(show, 60 * 1000);
    new MutationObserver(function () { if (last) show(); else { el.textContent = ''; fail(); } }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  window.CourseWx = { decodeMetar: decodeMetar, metarDecoder: metarDecoder, tafBlock: tafBlock };
})();
