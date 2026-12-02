// ═══════════════════════════════════════════════════════════════════════════════
//  [DF_US] 어노브 형식 페이로드 — UnPort.gs  (2026-12-01 민경 「닥포 대시보드 어노브 코드로 새로 만들어」)
//
//  · 대시보드 화면을 어노브(UN_US) 세포라 대시보드와 같은 코드로 쓰기 위한 파일.
//    어노브 Code.gs 의 파서(이커머스·실매출·유입·B&M·SKU)를 **고치지 않고 그대로** 옮겼고,
//    닥포 탭을 어노브 탭 이름·열 배치로 보여 주는 연결부(dfWrap_)만 새로 넣었다.
//  · 경로: /exec?token=…&fmt=un  (캐시 파일 dfus_dashboard_cache_un.json)
//    fmt 없이 부르면 기존 닥포 페이로드 그대로 — 옛 화면은 그대로 돈다.
//  · 시트에는 아무것도 쓰지 않는다.
//  · 어노브에만 있는 영역(캐나다·콜스·온사이트·KOL·이벤트·장부)은 빈 값으로 둔다.
// ═══════════════════════════════════════════════════════════════════════════════
var UN_CACHE_FILE_NAME = 'dfus_dashboard_cache_un.json';
var UN_CACHE_PROP_KEY  = 'DFUS_CACHE_UN_FILE_ID';
// 닥포는 연간 목표가 없다(MJ 2026-08-19) — 0 이면 화면이 목표 배지를 숨긴다
var UN_BM_TARGET = 0;

function buildPayloadUn_() {
  var real = openSS_();
  var tz = real.getSpreadsheetTimeZone();
  var ss = dfWrap_(real, tz);
  var warnings = [];
  var dss = null;
  try { dss = openDemandSS_(); } catch (e) { warnings.push('[수요전환] ' + e.message); }
  var ads = { rows: [], dict: { campaign: [], adgroup: [], creative: [] } };
  if (dss) { try { ads = adsToUn_(parseAdsSephora_(dss, warnings)); } catch (e) { warnings.push('[퍼포먼스 광고_RAW] ' + e.message); } }
  var demand = {};
  if (dss) { try { demand = parseDemand_(dss, warnings); } catch (e) { warnings.push('[세포라 대시보드용] ' + e.message); } }
  return {
    brand:     'DF_US',
    commerce:  parseCommerce(ss),
    portal:    portalSalesByDate_(real, tz),   // 온라인매출 탭 — 포털 Sales TY($) 날짜별 합 (어노브는 화면이 시트를 직접 읽는다)
    sales:     parseSales(ss),
    channel:   parseChannel(ss),
    onsite:    {},
    ads:       ads.rows,
    adsDict:   ads.dict,
    kol:       [],
    demand:    demand,
    kolError:  null,
    kolDebug:  null,
    bm:        (function () { try { return parseBM_(ss); } catch (e) { return { bmError: e.message }; } })(),
    skuSales:  (function () { try { return parseSkuSales_(ss); } catch (e) { return { skuSalesError: e.message }; } })(),
    ca:        {},
    ko:        {},
    warnings:  warnings,
    v:         CODE_VERSION,
    updatedAt: new Date().toISOString()
  };
}

// RAW_commerce 「Sales TY」(달러) → { 'YYYY-MM-DD': 합 } — 어노브 화면 onlReadSales_ 와 같은 값(I열 Sales TY)
function portalSalesByDate_(ss, tz) {
  var sh = ss.getSheetByName('RAW_commerce'); if (!sh) return {};
  var v = sh.getDataRange().getValues(), h = v[0];
  var iD = dfIdx_(h, '날짜', 'RAW_commerce'), iS = dfIdx_(h, 'Sales TY', 'RAW_commerce'), out = {};
  for (var i = 1; i < v.length; i++) {
    var d = v[i][iD] instanceof Date ? Utilities.formatDate(v[i][iD], tz, 'yyyy-MM-dd') : String(v[i][iD] || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    out[d] = Math.round(((out[d] || 0) + toNum(v[i][iS])) * 100) / 100;
  }
  return out;
}

// 닥포 「퍼포먼스 광고_RAW」 행(parseAdsSephora_) → 어노브 광고 행 형식
//  · 전환 매출·광고비는 이미 원화 · 캠페인/광고그룹/소재는 사전 번호로
var UN_ADS_MEDIA_ = { '메타': 'meta', '틱톡': 'tiktok', '구글': 'gsa', '유튜브': 'youtube' };
function adsToUn_(rows) {
  var dict = { campaign: [], adgroup: [], creative: [] }, ix = { campaign: {}, adgroup: {}, creative: {} };
  function di(k, v) { if (!(v in ix[k])) { ix[k][v] = dict[k].length; dict[k].push(v); } return ix[k][v]; }
  var out = rows.map(function (r) {
    var media = UN_ADS_MEDIA_[r.media] || String(r.media || '').toLowerCase();
    var t = String(r.opt || '').toLowerCase(), c = String(r.campaign || '').toLowerCase(), obj;
    if (media === 'meta') obj = t === 'view' ? '조회' : t === 'lpv' ? '트래픽(lpv)' : t === 'traf' ? '트래픽(click)' : t === 'pur' ? '전환(구매)' : t === 'cart' ? '전환(장바구니)' : t;
    else if (media === 'tiktok') obj = c.indexOf('search') !== -1 ? '검색' : '조회';
    else if (media === 'gsa') obj = '검색광고';
    else obj = t || media;
    var tok = String(r.campaign || '').split('_');
    return {
      date: r.date, week: '', media: media, objective: obj,
      impressions: r.impressions || 0, clicks: r.clicks || 0, spend: r.spend || 0,
      views: r.views || 0, purchases: r.purchases || 0, revenue: r.revenue || 0,
      atc: r.atc || 0, likes: r.likes || 0, comments: r.comments || 0, shares: r.shares || 0, saves: r.saves || 0,
      campaign: di('campaign', r.campaign || ''), adgroup: di('adgroup', r.adgroup || ''), creative: di('creative', r.creative || ''),
      goal: r.goal || '', opt: t, mode: tok.length >= 2 ? tok[tok.length - 2] : '', chan: 'sephora'
    };
  });
  return { rows: out, dict: dict };
}

// ── 캐시 (기존 닥포 캐시와 별도 파일) ─────────────────────────────────────────
function getUnCacheFile_(createIfMissing) {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(UN_CACHE_PROP_KEY);
  if (id) { try { var f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var it = DriveApp.getFilesByName(UN_CACHE_FILE_NAME);
  if (it.hasNext()) { var found = it.next(); props.setProperty(UN_CACHE_PROP_KEY, found.getId()); return found; }
  if (!createIfMissing) return null;
  var nf = DriveApp.createFile(UN_CACHE_FILE_NAME, '', MimeType.PLAIN_TEXT);
  props.setProperty(UN_CACHE_PROP_KEY, nf.getId());
  return nf;
}
function readUnCache_() {
  var f = getUnCacheFile_(false); if (!f) return null;
  var s = f.getBlob().getDataAsString();
  if (!s || s.length < 100 || s.charAt(0) !== '{') return null;
  return s;
}
function writeUnCache_(payload) {
  payload.servedFrom = 'cache'; payload.cacheBuiltAt = new Date().toISOString();
  var str = JSON.stringify(payload);
  getUnCacheFile_(true).setContent(str);
  return str.length;
}
function refreshUnCache() {
  var t0 = new Date().getTime();
  var bytes = writeUnCache_(buildPayloadUn_());
  Logger.log('어노브 형식 캐시 갱신 완료: ' + bytes + ' bytes, ' + Math.round((new Date().getTime() - t0) / 1000) + '초');
}

// ═══════════════════════════════════════════════════════════════════════════════
//  닥포(DF_US) 시트 → 어노브 형식 연결부 (2026-12-01)
//  어노브 Code.gs 의 파서를 그대로 쓰기 위해, 닥포 탭을 어노브 탭 이름·열 이름·열 순서로 보여 준다.
//  시트에는 아무것도 쓰지 않는다 (읽기 전용 가상 시트).
//   · Raw_유입     ← RAW_유입 : 어노브 7열 배치(Week, Date Range, Channel, Visits, Sales $, CVR, Sales ₩) · NA 채널 제외
//                               Sales ₩ = Sales $ × fxRate_(날짜)  (어노브 G열과 같은 환율 기준)
//   · Raw_실매출   ← RAW_실매출 · 원화 열 이름에 (₩) (어노브와 같은 이름)
//   · Raw_BM주간요약 ← InStock% 소수 → 퍼센트 숫자
//   · Raw_BM재고   ← 없는 열 보충: 물류센터실보유 = DC재고, 물류센터발주잔량 = 빈칸
//   · Raw_BM매장   ← Raw_BM창고 에 있는 매장번호(물류센터) 행 제외 · AFS → 매장판매가능수량
//   · 나머지 탭은 이름이 같으면 그대로
// ═══════════════════════════════════════════════════════════════════════════════
var DF_EXCLUDED_CHANNELS = ['NA'];

function dfVSheet_(name, vals, disp) {
  var w = 0; vals.forEach(function (r) { if (r.length > w) w = r.length; });
  var pad = function (rows) { return rows.map(function (r) { var a = r.slice(); while (a.length < w) a.push(''); return a; }); };
  vals = pad(vals); disp = pad(disp || vals.map(function (r) { return r.map(function (x) { return x === null || x === undefined ? '' : String(x); }); }));
  return {
    getName: function () { return name; },
    getLastRow: function () { return vals.length; },
    getLastColumn: function () { return w; },
    getDataRange: function () { return {
      getValues: function () { return vals.map(function (r) { return r.slice(); }); },
      getDisplayValues: function () { return disp.map(function (r) { return r.slice(); }); } }; }
  };
}

function dfIdx_(h, name, tab) {
  for (var i = 0; i < h.length; i++) if (String(h[i]).trim() === name) return i;
  throw new Error('[' + tab + '] 열 없음: ' + name);
}

function dfWrap_(ss, tz) {
  var cache = {};
  function real(n) { return ss.getSheetByName(n); }
  function build(n) {
    if (n === 'Raw_유입') {
      var s = real('RAW_유입'); if (!s) return null;
      var v = s.getDataRange().getValues(), h = v[0];
      var iD = dfIdx_(h, 'Date', 'RAW_유입'), iC = dfIdx_(h, 'Last Touch Channel', 'RAW_유입'),
          iV = dfIdx_(h, 'Visits TY', 'RAW_유입'), iS = dfIdx_(h, 'Sales TY', 'RAW_유입'),
          iR = dfIdx_(h, 'Conversion TY', 'RAW_유입'), iW = h.indexOf('주차');
      var out = [['Week', 'Date Range', 'Last Touch Channel', 'Visits TY', 'Sales TY ($)', 'Conversion TY (%)', 'Sales TY (₩)']];
      for (var i = 1; i < v.length; i++) {
        var r = v[i], ch = String(r[iC] || '').trim();
        if (!r[iD] || !ch || DF_EXCLUDED_CHANNELS.indexOf(ch) >= 0) continue;
        var usd = toNum(r[iS]);
        out.push([iW >= 0 ? r[iW] : '', r[iD], ch, r[iV], usd, r[iR], Math.round(usd * fxRate_(r[iD], tz) * 100) / 100]);
      }
      return dfVSheet_(n, out);
    }
    if (n === 'Raw_실매출') {
      // 원화 열 이름에 (₩)를 붙인다 — 어노브 parseSales 는 「b&m 매출」을 부분 일치로 찾아 (₩)가 붙은 시트에서 달러 열을 잡는다.
      //   닥포 원화 열 이름이 「B&M 매출」 그대로면 완전 일치로 원화 열이 잡혀 매출이 1,400배가 된다.
      var s2 = real('RAW_실매출'); if (!s2) return null;
      var v2 = s2.getDataRange().getValues(), h2 = v2[0].map(function (x) {
        var t = String(x).trim(); return (t === 'B&M 매출' || t === '.COM 매출' || t === '전체 매출') ? t + ' (₩)' : x; });
      return dfVSheet_(n, [h2].concat(v2.slice(1)));
    }
    if (n === 'Raw_BM주간요약') {
      // InStock% — 어노브 주간요약은 퍼센트 숫자(94.9), 닥포는 소수(0.949) → 퍼센트로 맞춘다 (SKU별 Raw_BM재고 는 둘 다 소수라 그대로)
      var s5 = real('Raw_BM주간요약'); if (!s5) return null;
      var v5 = s5.getDataRange().getValues(), iI = v5[0].indexOf('InStock%');
      if (iI < 0) return s5;
      return dfVSheet_(n, v5.map(function (r, i) {
        if (i === 0) return r; var x = r.slice(), t = x[iI];
        if (typeof t === 'number' && Math.abs(t) <= 1.5) x[iI] = Math.round(t * 10000) / 100;
        return x; }));
    }
    if (n === 'Raw_BM재고') {
      var s3 = real('Raw_BM재고'); if (!s3) return null;
      var v3 = s3.getDataRange().getValues(), h3 = v3[0];
      if (h3.indexOf('물류센터실보유') >= 0) return s3;
      var iDc = dfIdx_(h3, 'DC재고', 'Raw_BM재고');
      var o3 = v3.map(function (r, i) { return i === 0 ? r.concat(['물류센터실보유', '물류센터발주잔량']) : r.concat([r[iDc], '']); });
      return dfVSheet_(n, o3);
    }
    if (n === 'Raw_BM매장') {
      var s4 = real('Raw_BM매장'); if (!s4) return null;
      var v4 = s4.getDataRange().getValues(), h4 = v4[0].slice();
      var dc = {}, w = real('Raw_BM창고');
      if (w) { var vw = w.getDataRange().getValues(), iN = dfIdx_(vw[0], '매장번호', 'Raw_BM창고');
        for (var k = 1; k < vw.length; k++) if (vw[k][iN] !== '') dc[String(vw[k][iN]).trim()] = 1; }
      var iNo = dfIdx_(h4, '매장번호', 'Raw_BM매장'), iA = h4.indexOf('AFS');
      if (iA >= 0) h4[iA] = '매장판매가능수량';
      var o4 = [h4];
      for (var j = 1; j < v4.length; j++) if (!dc[String(v4[j][iNo]).trim()]) o4.push(v4[j]);
      return dfVSheet_(n, o4);
    }
    return real(n);
  }
  return {
    getSheetByName: function (n) { if (!(n in cache)) cache[n] = build(n); return cache[n]; },
    getSpreadsheetTimeZone: function () { return ss.getSpreadsheetTimeZone(); },
    getId: function () { return ss.getId ? ss.getId() : ''; }
  };
}

// ═══ 이하 어노브 Code.gs(2026-11-12 패치본) 원문 그대로 — 고치지 말 것. 바꾼 곳은 parseBM_ 의 TARGET 한 줄뿐 ═══
function parseCommerce(ss) {
  return parseCommerceFrom_(ss, 'RAW_commerce', null);
}

// 시트 이름을 받는 일반형 (2026-10-12 캐나다 이커머스). 미국 호출(countryOnly = null)은 위 「전」과 같은 줄을 같은 순서로 실행한다.
// countryOnly 가 있으면 「국가」 열(이름 완전 일치)이 그 값인 행만 남긴다 — RAW_CA_commerce 에는 캐나다 사이트에서 본 미국 번호 행(US)이 섞여 있다.
function parseCommerceFrom_(ss, tabName, countryOnly) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('시트 없음: ' + tabName);
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const hdrs = rows[0].map(h => String(h).toLowerCase().trim());
  const iDate = findCol(hdrs, ['날짜','date'],                       0);
  const iSku  = findCol(hdrs, ['sku number','sku번호','sku'],        3);
  const iVis  = findCol(hdrs, ['visits ty','visits'],               5);
  const iOrd  = findCol(hdrs, ['주문 수량','주문수량','주문수','order qty','orders'], 17);
  const iCat  = findColExact(hdrs, ['상품 구분','category'],        18);
  const iCatD = findCol(hdrs, ['상품 구분_상세','catdetail','category detail'], 19);
  const iMon  = findColExact(hdrs, ['월','month'],                  21);
  // 국가 열 — 부분 일치·폴백 없이 이름 완전 일치로만. 못 찾으면 틀린 열을 쓰지 않고 멈춘다
  var iCty = -1;
  if (countryOnly) {
    iCty = hdrs.indexOf('국가');
    if (iCty < 0) throw new Error('[' + tabName + '] 「국가」 열을 찾을 수 없음');
  }

  const result = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    if (iCty >= 0 && String(r[iCty]).trim().toUpperCase() !== countryOnly) continue;
    var dateStr = fmtDate(r[iDate]);
    if (!dateStr) continue;
    var sku = parseInt(r[iSku]);
    if (isNaN(sku) || sku === 0) continue;
    var mon = parseInt(r[iMon]) || 1;
    result.push({
      date:      dateStr,
      sku:       sku,
      visits:    toNum(r[iVis]),
      orders:    toNum(r[iOrd]),
      cat:       String(r[iCat]  || '').trim(),
      catDetail: String(r[iCatD] || '').trim(),
      month:     String(mon).padStart(2,'0')
    });
  }
  return result;
}

// ── Raw_실매출 파싱 ───────────────────────────────────────────────────────────
function parseSales(ss) {
  const sheet = ss.getSheetByName('Raw_실매출');
  if (!sheet) throw new Error('시트 없음: Raw_실매출');
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const hdrs  = rows[0].map(h => String(h).toLowerCase().trim());
  const iDate  = findCol(hdrs, ['날짜','date'],       0);
  const iBam   = findColExact(hdrs, ['b&m 매출'],     5);
  const iCom   = findColExact(hdrs, ['.com 매출'],    6);
  const iTotal = findColExact(hdrs, ['전체 매출'],    7);

  const result = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var dateStr = fmtDate(r[iDate]);
    if (!dateStr) continue;
    var total = toNum(r[iTotal]);
    var com   = toNum(r[iCom]);
    var bam   = toNum(r[iBam]);
    if (total === 0) total = com + bam;
    result.push({ date: dateStr, total: total, com: com, bam: bam });
  }
  return result;
}

// ── Raw_유입 파싱 ─────────────────────────────────────────────────────────────
// ── Raw_유입 파싱 (일 단위) ───────────────────────────────────────────────
function parseChannel(ss) {
  return parseChannelFrom_(ss, 'Raw_유입');
}

// 시트 이름을 받는 일반형 (2026-10-12 캐나다 유입). 본문은 기존 parseChannel 과 같다.
// ⚠ 매출 열 검색어가 헤더 「Sales TY (₩)」와 맞지 않아 폴백 6(G열)으로 읽는다 — 미국·캐나다 모두 G열이 원화라 결과가 맞다. 이 동작을 바꾸지 않는다.
//   (캐나다 G열 = E(C$) × H1(1000) · 미국 G열 = E($) × H1(1500))
function parseChannelFrom_(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error('시트 없음: ' + tabName);
  const rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return [];

  const hdrs = rows[0].map(h => String(h).toLowerCase().trim());
  const iDate = findCol(hdrs, ['date range','daterange','날짜','일자'], 1);
  const iCh   = findCol(hdrs, ['channel','last touch channel','채널'], 2);
const iVis  = findCol(hdrs, ['visits ty','visits','방문수'], 3);
  const iSal  = findCol(hdrs, ['sales ty (원)','매출(원)','sales (원)'], 6);
  const iCvr  = findCol(hdrs, ['conversion ty (%)','conversion rate','cvr','전환율'], 5);

  const result = [];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var dateStr = fmtDate(r[iDate]);          // 'YYYY-MM-DD'
    var ch = String(r[iCh] || '').trim();
    if (!dateStr || !ch) continue;
    var cvrRaw = r[iCvr];
    var cvr = (typeof cvrRaw === 'number') ? cvrRaw
            : (parseFloat(String(cvrRaw || '').replace(/[^0-9.\-]/g, '')) / 100 || 0);
    result.push({
      date:    dateStr,
      channel: ch,
      visits:  toNum(r[iVis]),
      sales:   toNum(r[iSal]),
      cvr:     cvr                            // 소수 (0.0073 = 0.73%)
    });
  }
  return result;
}

function findCol(hdrs, terms, fallback) {
  for (var t = 0; t < terms.length; t++) {
    for (var i = 0; i < hdrs.length; i++) {
      if (hdrs[i].includes(terms[t])) return i;
    }
  }
  return fallback;
}

function findColExact(hdrs, terms, fallback) {
  for (var t = 0; t < terms.length; t++) {
    var idx = hdrs.indexOf(terms[t]);
    if (idx >= 0) return idx;
  }
  return findCol(hdrs, terms, fallback);
}

function fmtDate(val) {
  if (!val) return null;
  var d = (val instanceof Date) ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  var y = d.getFullYear();
  var m = String(d.getMonth()+1).padStart(2,'0');
  var day = String(d.getDate()).padStart(2,'0');
  if (y < 2000 || y > 2100) return null;
  return y + '-' + m + '-' + day;
}

function toNum(val) {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  return parseFloat(String(val).replace(/[,$%\s]/g,'')) || 0;
}



// ═══════════════════════════════════════════════════════════════════════════════
//  B&M · 재고 탭 파서 (2026-08-03 신설)
//  원천: Raw_BM주간요약 / Raw_BM재고 / Raw_BM매장 / Raw_BM_권역매핑 / Raw_실매출
//  ⚠ 열은 bmCol_()로 헤더 이름으로 잡는다 (2026-09-22 전환 · 이전에는 위치 고정이었다)
//     달러 열과 원화 열의 이름이 겹치는 곳이 있어 bmCol_은 「첫 매치」를 반환한다 —
//     금액 열은 달러 후보를 앞에 둔 배열로 넘겨야 한다(2026-09-27 정정 — 이전 주석은 틀렸다).
//  ⚠ 기존 parse* 함수와 변수·스코프를 공유하지 않는다
// ═══════════════════════════════════════════════════════════════════════════════
function bmNum_(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined || v === '') return null;
  var t = String(v).replace(/,/g, '').replace(/\$/g, '').trim();
  if (t === '' || t === '-') return null;
  var pct = t.slice(-1) === '%';
  if (pct) t = t.slice(0, -1);
  var x = parseFloat(t);
  if (isNaN(x)) return null;
  return pct ? x / 100 : x;
}
function bmDate_(v) {
  if (v instanceof Date) return v;
  if (!v) return null;
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
function bmMMDD_(d) {
  if (!d) return '';
  return ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2);
}
function bmISO_(d) {
  if (!d) return '';
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
// 주 중앙일(수요일 = 주종료일 - 3) → 달을 걸친 주차는 날이 더 많은 달로 배정
function bmMonthKey_(wend) {
  var w = new Date(wend.getTime() - 3 * 86400000);
  return w.getFullYear() + '-' + ('0' + (w.getMonth() + 1)).slice(-2);
}
function bmTier_(v) {
  if (v >= 200) return 'Tier 1';
  if (v >= 100) return 'Tier 2';
  if (v >= 50)  return 'Tier 3';
  return 'Tier 4';
}
function bmRound_(v) { return v === null || v === undefined ? null : Math.round(v); }

// 헤더 이름으로 열 인덱스를 찾는다. 없으면 즉시 throw —
// 조용히 0이 되어 틀린 값이 화면에 나가는 것을 막기 위한 것이다.
function bmCol_(headerRow, name, tabName) {
  // name은 문자열 또는 후보 배열. 배열이면 앞에서부터 먼저 찾은 것을 쓴다.
  // 시트에는 달러 열과 원화 열이 같이 있고, 달러 열에만 ($)가 붙어 있다.
  //    그래서 단일 문자열로 찾으면 원화 열이 잡힌다 —
  //    2026-09-22~09-27 대시보드 매출이 1,500배로 표시된 원인이 이것이다.
  //    금액 열은 반드시 달러 후보를 앞에 둔 배열로 넘긴다.
  var cand = (typeof name === "string") ? [name] : name;
  for (var i = 0; i < cand.length; i++) {
    for (var k = 0; k < headerRow.length; k++) {
      if (String(headerRow[k]).trim() === cand[i]) return k;
    }
  }
  throw new Error("[" + tabName + "] 열 이름을 찾을 수 없음: " + cand.join(" / "));
}

function bmColOpt_(headerRow, name) {
  // 없어도 되는 열. 못 찾으면 -1을 반환한다(bmCol_과 달리 throw 하지 않는다).
  var cand = (typeof name === 'string') ? [name] : name;
  for (var i = 0; i < cand.length; i++) {
    for (var k = 0; k < headerRow.length; k++) {
      if (String(headerRow[k]).trim() === cand[i]) return k;
    }
  }
  return -1;
}

function parseBM_(ss) {
  var TARGET = (typeof UN_BM_TARGET !== "undefined") ? UN_BM_TARGET : 5000000, FY_WEEKS = 52;   // 닥포: UnPort.gs UN_BM_TARGET

  // ── 1) 주간요약 (주차별 확정 집계) ──────────────────────────────────────────
  var shS = ss.getSheetByName('Raw_BM주간요약');
  if (!shS) throw new Error('시트 없음: Raw_BM주간요약');
  var rowsS = shS.getDataRange().getValues();
  var sH = rowsS[0];
  var sWk=bmCol_(sH,'주차','Raw_BM주간요약'),     sWe=bmCol_(sH,'주종료일','Raw_BM주간요약'),
      sBm=bmCol_(sH,['B&M매출 ($)','B&M매출'],'Raw_BM주간요약'),  sCom=bmCol_(sH,['.COM매출 ($)','.COM매출'],'Raw_BM주간요약'),
      sIns=bmCol_(sH,'InStock%','Raw_BM주간요약'),sStores=bmCol_(sH,'활성매장수','Raw_BM주간요약'),
      sSpd=bmCol_(sH,'SpD','Raw_BM주간요약'),     sCoh=bmCol_(sH,'.COM_OH','Raw_BM주간요약'),
      sCoo=bmCol_(sH,'.COM_OO','Raw_BM주간요약'), sYb=bmCol_(sH,['YTD_B&M ($)','YTD_B&M'],'Raw_BM주간요약'),
      sYc=bmCol_(sH,['YTD_COM ($)','YTD_COM'],'Raw_BM주간요약'),  sYt=bmCol_(sH,['YTD_전체 ($)','YTD_전체'],'Raw_BM주간요약');
  // 출처 열 폐지(2026-09-27) — 전 주차가 세포라 원본이라 더 읽지 않는다.
  // 2026-09-23 신설 4열은 옛 시트에서도 죽지 않도록 옵션(bmColOpt_)으로 읽는다.
  var sInvS=bmColOpt_(sH,['매장재고합($)','매장재고합']),
      sInvW=bmColOpt_(sH,['창고재고합($)','창고재고합']),
      sDcOH=bmColOpt_(sH,['물류센터실보유합(개)','물류센터실보유합']),
      sDcOO=bmColOpt_(sH,['물류센터발주잔량합(개)','물류센터발주잔량합']);
  var weeks = [], wend = {}, wk_bm = [], wk_com = [], wendObj = {};
  var inv_weeks = [], wk_instock = [], wk_comoh = [], wk_com_inv = [], inv_src = [];
  var wk_inv_store = [], wk_inv_wh = [], wk_dc_oh = [], wk_dc_oo = [];
  var lastS = null, prevS = null;
  for (var i = 1; i < rowsS.length; i++) {
    var r = rowsS[i];
    if (!r[sWk]) continue;
    var wk = String(r[sWk]).trim(), we = bmDate_(r[sWe]);
    weeks.push(wk); wend[wk] = bmMMDD_(we); wendObj[wk] = we;
    wk_bm.push(bmRound_(bmNum_(r[sBm]))); wk_com.push(bmRound_(bmNum_(r[sCom])));
    var ins = bmNum_(r[sIns]);
    if (ins !== null) {
      inv_weeks.push(wk);
      wk_instock.push(Math.round(ins * 100) / 100);
      wk_comoh.push(bmRound_(bmNum_(r[sCoh])));
      wk_com_inv.push(bmNum_(r[sCom]));
      inv_src.push('raw');   // 출처 열 폐지(2026-09-27) — 전 주차 세포라 원본
      wk_inv_store.push(sInvS >= 0 ? bmRound_(bmNum_(r[sInvS])) : null);
      wk_inv_wh.push(   sInvW >= 0 ? bmRound_(bmNum_(r[sInvW])) : null);
      wk_dc_oh.push(    sDcOH >= 0 ? bmRound_(bmNum_(r[sDcOH])) : null);
      wk_dc_oo.push(    sDcOO >= 0 ? bmRound_(bmNum_(r[sDcOO])) : null);
    }
    prevS = lastS; lastS = r;
  }

  // ── 2) 월별 (주 중앙일 기준) ────────────────────────────────────────────────
  var mKeys = [], mBm = {}, mCom = {}, mCnt = {};
  for (var i = 0; i < weeks.length; i++) {
    var k = bmMonthKey_(wendObj[weeks[i]]);
    if (mBm[k] === undefined) { mKeys.push(k); mBm[k] = 0; mCom[k] = 0; mCnt[k] = 0; }
    mBm[k] += wk_bm[i] || 0; mCom[k] += wk_com[i] || 0; mCnt[k]++;
  }
  mKeys.sort();
  var months = mKeys, mon_bm = [], mon_com = [], mon_wks = [], mon_full = [];
  for (var i = 0; i < mKeys.length; i++) {
    mon_bm.push(mBm[mKeys[i]]); mon_com.push(mCom[mKeys[i]]); mon_wks.push(mCnt[mKeys[i]]);
    mon_full.push(i !== 0 && i !== mKeys.length - 1 ? true : mCnt[mKeys[i]] >= 4);
  }

  // ── 3) 일별 (Raw_실매출 재사용) ─────────────────────────────────────────────
  var ddates = [], dbm = [], dcom = [];
  try {
    var shD = ss.getSheetByName('Raw_실매출');
    var rowsD = shD.getDataRange().getValues();
    var dH = rowsD[0];
    var dDt=bmCol_(dH,'날짜','Raw_실매출'), dBm=bmCol_(dH,'B&M 매출 ($)','Raw_실매출'),
        dCom=bmCol_(dH,'.COM 매출 ($)','Raw_실매출');
    for (var i = 1; i < rowsD.length; i++) {
      var rd = rowsD[i];
      if (!rd[dDt]) continue;
      ddates.push(bmISO_(bmDate_(rd[dDt])));
      dbm.push(bmRound_(bmNum_(rd[dBm])) || 0);
      dcom.push(bmRound_(bmNum_(rd[dCom])) || 0);
    }
  } catch (e) { ddates = []; dbm = []; dcom = []; }

  // ── 4) SKU 재고 (최신 주차) ─────────────────────────────────────────────────
  var shI = ss.getSheetByName('Raw_BM재고');
  if (!shI) throw new Error('시트 없음: Raw_BM재고');
  var rowsI = shI.getDataRange().getValues();
  var qH = rowsI[0];
  var qWk=bmCol_(qH,'주차','Raw_BM재고'),        qSku=bmCol_(qH,'SKU','Raw_BM재고'),
      qNm=bmCol_(qH,'제품명','Raw_BM재고'),       qPr=bmCol_(qH,'정가','Raw_BM재고'),
      qBm=bmCol_(qH,['B&M매출 ($)','B&M매출'],'Raw_BM재고'),      qCom=bmCol_(qH,['.COM매출 ($)','.COM매출'],'Raw_BM재고'),
      qAct=bmCol_(qH,['배치 매장수','배치매장수'],'Raw_BM재고'),   qIns=bmCol_(qH,'InStock%','Raw_BM재고'),
      qOos=bmCol_(qH,['품절 매장수','품절매장수'],'Raw_BM재고'),   qSi=bmCol_(qH,'매장재고','Raw_BM재고'),
      qDc=bmCol_(qH,['물류센터합계','DC재고'],'Raw_BM재고'),       qWos=bmCol_(qH,['재고소진주수','WOS'],'Raw_BM재고'),
      qCoh=bmCol_(qH,'.COM_OH','Raw_BM재고'),     qCoo=bmCol_(qH,'.COM_OO','Raw_BM재고'),
      qCw=bmCol_(qH,['닷컴재고소진주수','.COM_WOS'],'Raw_BM재고'),
      qDcOH=bmCol_(qH,['물류센터실보유','DC실보유'],'Raw_BM재고'),   qDcOO=bmCol_(qH,['물류센터발주잔량','DC발주잔량'],'Raw_BM재고');
  var curWk = weeks[weeks.length - 1];
  var skus = [];
  for (var i = 1; i < rowsI.length; i++) {
    var ri = rowsI[i];
    if (!ri[qWk] || String(ri[qWk]).trim() !== curWk) continue;
    var act = bmNum_(ri[qAct]);
    var ispv = bmNum_(ri[qIns]);
    var siV = bmRound_(bmNum_(ri[qSi])) || 0;
    var dcOHv = bmRound_(bmNum_(ri[qDcOH])) || 0;
    var dcOOv = bmRound_(bmNum_(ri[qDcOO])) || 0;
    var cohV = bmRound_(bmNum_(ri[qCoh])) || 0;
    var cooV = bmRound_(bmNum_(ri[qCoo])) || 0;
    var wosRaw = bmNum_(ri[qWos]);
    var cwRaw = bmNum_(ri[qCw]);
    var avgBM = wosRaw > 0 ? (siV + dcOHv + dcOOv) / wosRaw : null;
    var avgCOM = cwRaw > 0 ? (cohV + cooV) / cwRaw : null;
    skus.push({
      id: bmNum_(ri[qSku]), n: String(ri[qNm] || '').trim(), p: bmNum_(ri[qPr]),
      bm: bmRound_(bmNum_(ri[qBm])) || 0, com: bmRound_(bmNum_(ri[qCom])) || 0,
      isp: (act && ispv !== null) ? Math.round(ispv * 1000) / 10 : null,
      oos: bmRound_(bmNum_(ri[qOos])) || 0,
      si: siV, dc: bmRound_(bmNum_(ri[qDc])) || 0,
      wos: wosRaw ? Math.round(wosRaw * 10) / 10 : null,
      coh: cohV, coo: cooV,
      cw: cwRaw ? Math.round(cwRaw * 10) / 10 : null,
      co: !act,
      dcOH: dcOHv, dcOO: dcOOv,
      wosNow: avgBM ? Math.round((siV + dcOHv) / avgBM * 100) / 100 : null,
      wosIn: avgBM ? Math.round(dcOOv / avgBM * 100) / 100 : null,
      wosDC: avgBM ? Math.round(dcOHv / avgBM * 100) / 100 : null,
      cwNow: avgCOM ? Math.round(cohV / avgCOM * 100) / 100 : null,
      cwIn: avgCOM ? Math.round(cooV / avgCOM * 100) / 100 : null
    });
  }

  // ── 5) 권역 매핑 (없으면 빈 맵으로 진행) ────────────────────────────────────
  var regByNo = {}, korByNo = {}, regByName = {}, korByName = {};
  var shR = ss.getSheetByName('Raw_BM_권역매핑');
  if (shR) {
    var rowsR = shR.getDataRange().getValues();
    var gH = rowsR[0];
    var gNo=bmCol_(gH,'Location Number','Raw_BM_권역매핑'), gNm=bmCol_(gH,'Store Name','Raw_BM_권역매핑'),
        gReg=bmCol_(gH,'Region','Raw_BM_권역매핑'),        gKor=bmCol_(gH,'지역 설명','Raw_BM_권역매핑');
    for (var i = 1; i < rowsR.length; i++) {
      var rr = rowsR[i];
      if (!rr[gNo]) continue;
      var no = String(bmNum_(rr[gNo])), nm = String(rr[gNm] || '').trim();
      regByNo[no] = String(rr[gReg] || '').trim(); korByNo[no] = String(rr[gKor] || '').trim();
      if (nm) { regByName[nm] = regByNo[no]; korByName[nm] = korByNo[no]; }
    }
  }

  // ── 6) 매장 (매장명 기준 주차 피벗) ─────────────────────────────────────────
  var shT = ss.getSheetByName('Raw_BM매장');
  if (!shT) throw new Error('시트 없음: Raw_BM매장');
  var rowsT = shT.getDataRange().getValues();
  var tH = rowsT[0];
  var tWk=bmCol_(tH,'주차','Raw_BM매장'),   tNo=bmCol_(tH,'매장번호','Raw_BM매장'),
      tNm=bmCol_(tH,'매장명','Raw_BM매장'), tSal=bmCol_(tH,'주간매출','Raw_BM매장'),
      tInv=bmCol_(tH,'매장재고','Raw_BM매장');
  var wIdx = {}; for (var i = 0; i < weeks.length; i++) wIdx[weeks[i]] = i;
  var stMap = {};
  for (var i = 1; i < rowsT.length; i++) {
    var rt = rowsT[i];
    if (!rt[tWk]) continue;
    var wk2 = String(rt[tWk]).trim(); if (wIdx[wk2] === undefined) continue;
    var nm2 = String(rt[tNm] || '').trim(); if (!nm2 || nm2.toUpperCase() === 'TOTAL') continue;
    var st = stMap[nm2];
    if (!st) { st = stMap[nm2] = { n: nm2, no: null, hist: new Array(weeks.length).fill(null), inv: 0 }; }
    if (rt[tNo] !== '' && rt[tNo] !== null && st.no === null) st.no = String(bmNum_(rt[tNo]));
    st.hist[wIdx[wk2]] = bmRound_(bmNum_(rt[tSal])) || 0;
    if (wk2 === curWk) st.inv = bmRound_(bmNum_(rt[tInv])) || 0;
  }
  var stores = [], tiers = { 'Tier 1': 0, 'Tier 2': 0, 'Tier 3': 0, 'Tier 4': 0 };
  var regAgg = {};
  var ci = weeks.length - 1, pi = weeks.length - 2;
  for (var nm3 in stMap) {
    var s2 = stMap[nm3];
    var cur = s2.hist[ci];
    if (!(cur > 0)) continue;
    var l4 = 0, c4 = 0;
    for (var j = Math.max(0, ci - 3); j <= ci; j++) { l4 += s2.hist[j] || 0; c4++; }
    var last4 = Math.round(l4 / (c4 || 1));
    var prev = s2.hist[pi] || 0, wow = cur - prev;
    var tier = bmTier_(last4);
    tiers[tier]++;
    var reg = (s2.no && regByNo[s2.no]) || regByName[s2.n] || '미매핑';
    var kor = (s2.no && korByNo[s2.no]) || korByName[s2.n] || '';
    var wos2 = last4 > 0 ? Math.round(s2.inv / last4 * 10) / 10 : 0;
    stores.push([s2.n, reg, tier, s2.hist, last4, cur, prev, s2.inv, wos2,
                 wow > 0 ? '▲' : (wow < 0 ? '▼' : '–'), kor]);
    if (!regAgg[reg]) regAgg[reg] = { region: reg, stores: 0, sales25: 0, inv: 0, prevSales: 0, prevStores: 0 };
    regAgg[reg].stores++; regAgg[reg].sales25 += cur; regAgg[reg].inv += s2.inv;
    if (prev > 0) { regAgg[reg].prevSales += prev; regAgg[reg].prevStores++; }
  }
  stores.sort(function (a, b) { return b[5] - a[5]; });
  var regions = [];
  for (var rk in regAgg) {
    var g = regAgg[rk];
    regions.push({ region: g.region, stores: g.stores, inv: g.inv, sales25: g.sales25,
      spd25: g.stores ? Math.round(g.sales25 / g.stores * 10) / 10 : 0,
      spd24: g.prevStores ? Math.round(g.prevSales / g.prevStores * 10) / 10 : 0 });
  }
  regions.sort(function (a, b) { return b.spd25 - a.spd25; });

  // ── 7) KPI · 목표 ───────────────────────────────────────────────────────────
  var L = lastS, P = prevS;
  var doneN = parseInt(curWk.replace('W', ''), 10);
  var cum = bmNum_(L[sYt]) || 0;
  var kpi = {
    ttl:     [bmRound_(bmNum_(L[sBm])) + bmRound_(bmNum_(L[sCom])), bmRound_(bmNum_(P[sBm])) + bmRound_(bmNum_(P[sCom]))],
    bm:      [bmRound_(bmNum_(L[sBm])), bmRound_(bmNum_(P[sBm]))],
    com:     [bmRound_(bmNum_(L[sCom])), bmRound_(bmNum_(P[sCom]))],
    instock: [Math.round(bmNum_(L[sIns]) * 100) / 100, Math.round(bmNum_(P[sIns]) * 100) / 100],
    spd:     [Math.round(bmNum_(L[sSpd]) * 10) / 10, Math.round(bmNum_(P[sSpd]) * 10) / 10],
    stores:  [bmRound_(bmNum_(L[sStores])), bmRound_(bmNum_(P[sStores]))],
    comoh:   [bmRound_(bmNum_(L[sCoh])), bmRound_(bmNum_(P[sCoh]))],
    comoo:   bmRound_(bmNum_(L[sCoo]))
  };
  var goal = {
    cum: Math.round(cum), ytd_bm: Math.round(bmNum_(L[sYb]) || 0), ytd_com: Math.round(bmNum_(L[sYc]) || 0),
    target: TARGET, weeks_done: doneN, weeks_left: FY_WEEKS - doneN,
    wk_target: Math.round(TARGET / FY_WEEKS), wk_cur: Math.round(cum / doneN),
    need: Math.round((TARGET - cum) / Math.max(1, FY_WEEKS - doneN)),
    pace_ideal: Math.round(TARGET / FY_WEEKS * doneN)
  };

  return { kpi: kpi, goal: goal, weeks: weeks, wend: wend, wk_bm: wk_bm, wk_com: wk_com,
    inv_weeks: inv_weeks, wk_instock: wk_instock, wk_comoh: wk_comoh, wk_com_inv: wk_com_inv,
    inv_src: inv_src, months: months, mon_bm: mon_bm, mon_com: mon_com, mon_full: mon_full,
    mon_wks: mon_wks, ddates: ddates, dbm: dbm, dcom: dcom, skus: skus, stores: stores,
    tiers: tiers, regions: regions,
    wk_inv_store: wk_inv_store, wk_inv_wh: wk_inv_wh, wk_dc_oh: wk_dc_oh, wk_dc_oo: wk_dc_oo,
    curWeek: curWk };
}

// ═══ 콜스(Sephora at Kohl's) — 2026-10-15 ═══════════════════════════════════
function parseSkuSales_(ss) {
  var num = function (v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return v;
    var s = String(v).replace(/[₩$,%\s]/g, '');
    var n = parseFloat(s);
    return isNaN(n) ? 0 : n;
  };
  var numOrNull = function (v) {
    if (v === null || v === undefined || v === '') return null;
    return num(v);
  };
  var findCol = function (headers, name) {
    // name은 문자열 또는 후보 배열(앞이 우선).
    // 시트 열 이름을 바꾸는 기간에 새 이름과 옛 이름을 함께 받기 위한 것이다.
    var cand = (typeof name === 'string') ? [name] : name;
    for (var c = 0; c < cand.length; c++) {
      for (var i = 0; i < headers.length; i++) {
        if (String(headers[i]).trim() === String(cand[c]).trim()) return i;
      }
    }
    return -1;
  };
  var readTab = function (tabName) {
    var sh = ss.getSheetByName(tabName);
    if (!sh) return { headers: [], rows: [] };
    var vals = sh.getDataRange().getValues();
    return { headers: vals[0] || [], rows: vals.slice(1) };
  };
  var ymd = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var s = String(v).trim();
    return s ? s.slice(0, 10) : '';
  };
  var skuKey = function (v) {
    if (v === null || v === undefined || v === '') return '';
    var n = num(v);
    return n ? String(Math.round(n)) : String(v).trim();
  };

  // ---------- 1) 구분자 — 친숙명 · 정가 · 닷컴전용 ----------
  var G = readTab('구분자');
  var gSku   = findCol(G.headers, 'Sku Number');
  var gNm    = findCol(G.headers, '친숙명 (표시용)');
  var gDesc  = findCol(G.headers, 'Sku Description');
  var gGrp   = findCol(G.headers, '상품 구분');
  var gLine  = findCol(G.headers, '상품 구분_상세');
  var gDot   = findCol(G.headers, '닷컴전용');
  var gPrice = findCol(G.headers, '정가');
  var meta = {};
  G.rows.forEach(function (r) {
    var k = skuKey(r[gSku]);
    if (!k) return;
    var nm = gNm >= 0 ? String(r[gNm] || '').trim() : '';
    if (!nm || nm.indexOf('⚠') === 0) nm = gDesc >= 0 ? String(r[gDesc] || '').trim() : '';
    meta[k] = {
      nm: nm || k,
      grp: gGrp >= 0 ? String(r[gGrp] || '').trim() : '',
      line: gLine >= 0 ? String(r[gLine] || '').trim() : '',
      dot: gDot >= 0 && String(r[gDot] || '').trim().toUpperCase() === 'Y',
      price: gPrice >= 0 ? numOrNull(r[gPrice]) : null
    };
  });

  // ---------- 2) 주간 ----------
  var Wt = readTab('Raw_실매출_SKU별_주간');
  var wWk = findCol(Wt.headers, '주차');
  var wEnd = findCol(Wt.headers, '주종료일');
  var wSku = findCol(Wt.headers, 'SKU번호');
  var wNm  = findCol(Wt.headers, '제품명');
  var wB   = findCol(Wt.headers, 'B&M매출 ($)');
  var wC   = findCol(Wt.headers, '.COM매출 ($)');
  var wT   = findCol(Wt.headers, '전체매출 ($)');
  var wBu  = findCol(Wt.headers, 'B&M수량');
  var wCu  = findCol(Wt.headers, '.COM수량');
  var wTu  = findCol(Wt.headers, '전체수량');
  var W = [], SRC = {}, WR = {}, tot = {};
  Wt.rows.forEach(function (r) {
    var wk = String(r[wWk] || '').trim();
    var sk = skuKey(r[wSku]);
    if (!wk || !sk) return;
    var end = ymd(r[wEnd]);
    W.push([wk, end, sk,
      Math.round(num(r[wB]) * 100) / 100,
      Math.round(num(r[wC]) * 100) / 100,
      Math.round(num(r[wT]) * 100) / 100,
      numOrNull(r[wBu]), numOrNull(r[wCu]), numOrNull(r[wTu])]);
    if (SRC[wk] === undefined) {
      SRC[wk] = 1;   // 출처 열 폐지(2026-09-27) — 전 주차 세포라 원본
    }
    if (end && !WR[wk]) {
      var d = new Date(end + 'T00:00:00');
      var st = new Date(d.getTime() - 6 * 864e5);
      WR[wk] = [Utilities.formatDate(st, Session.getScriptTimeZone(), 'yyyy-MM-dd'), end];
    }
    if (!meta[sk]) meta[sk] = { nm: String(r[wNm] || sk).trim(), grp: '', line: '', dot: false, price: null };
    tot[sk] = (tot[sk] || 0) + num(r[wT]);
  });

  // ---------- 3) 일간 ----------
  var Dt = readTab('Raw_실매출_SKU별_일간');
  var dDay = findCol(Dt.headers, '일');
  var dSku = findCol(Dt.headers, 'SKU번호');
  var dB   = findCol(Dt.headers, 'B&M매출 ($)');
  var dC   = findCol(Dt.headers, '.COM매출 ($)');
  var dT   = findCol(Dt.headers, '전체매출 ($)');
  var dBu  = findCol(Dt.headers, 'B&M수량');
  var dCu  = findCol(Dt.headers, '.COM수량');
  var dTu  = findCol(Dt.headers, '전체수량');
  var D = [];
  Dt.rows.forEach(function (r) {
    var dy = ymd(r[dDay]);
    var sk = skuKey(r[dSku]);
    if (!dy || !sk) return;
    D.push([dy, sk,
      Math.round(num(r[dB]) * 100) / 100,
      Math.round(num(r[dC]) * 100) / 100,
      Math.round(num(r[dT]) * 100) / 100,
      num(r[dBu]), num(r[dCu]), num(r[dTu])]);
  });

  // ---------- 4) 재고 (Raw_BM재고) ----------
  var Iv = readTab('Raw_BM재고');
  var iWk   = findCol(Iv.headers, '주차');
  var iSku  = findCol(Iv.headers, 'SKU');
  var iOos  = findCol(Iv.headers, ['품절 매장수','품절매장수']);
  var iHold = findCol(Iv.headers, ['재고 보유 매장수','재고보유매장수']);
  var iIns  = findCol(Iv.headers, 'InStock%');
  var iWos  = findCol(Iv.headers, ['재고소진주수','WOS']);
  var iOh   = findCol(Iv.headers, '.COM_OH');
  var iOo   = findCol(Iv.headers, '.COM_OO');
  var iCw   = findCol(Iv.headers, ['닷컴재고소진주수','.COM_WOS']);
  var IV = {};
  Iv.rows.forEach(function (r) {
    var wk = String(r[iWk] || '').trim();
    var sk = skuKey(r[iSku]);
    if (!wk || !sk) return;
    IV[wk + '|' + sk] = [
      numOrNull(r[iOos]), numOrNull(r[iHold]), numOrNull(r[iIns]), numOrNull(r[iWos]),
      numOrNull(r[iOh]), numOrNull(r[iOo]), numOrNull(r[iCw])
    ];
  });

  // ---------- 5) 프로모션 (Raw_이벤트, 기간형만) ----------
  var Ev = readTab('Raw_이벤트');
  var eId = findCol(Ev.headers, 'id');
  var eS  = findCol(Ev.headers, 'start');
  var eE  = findCol(Ev.headers, 'end');
  var eT  = findCol(Ev.headers, 'type');
  var eP  = findCol(Ev.headers, 'placement');
  var ePr = findCol(Ev.headers, 'product');
  var EV = [];
  Ev.rows.forEach(function (r) {
    var t = String(r[eT] || '');
    if (t.indexOf('프로모') < 0 && t.toLowerCase().indexOf('promo') < 0) return;
    var s = ymd(r[eS]), e = ymd(r[eE]) || ymd(r[eS]);
    if (!s || s === e) return;                     // 단발(하루) 이벤트는 제외
    EV.push({ id: String(r[eId] || ''), s: s, e: e, t: t,
              p: String(r[eP] || ''), pr: String(r[ePr] || '') });
  });

  // ---------- 6) SKU 목록 — 전 구간 매출 0이면 제외 ----------
  var skus = Object.keys(tot).filter(function (k) { return Math.abs(tot[k]) > 0.005; });
  skus.sort(function (a, b) { return tot[b] - tot[a]; });
  var metaOut = {};
  skus.forEach(function (k) { metaOut[k] = meta[k] || { nm: k, grp: '', line: '', dot: false, price: null }; });

  return { meta: metaOut, skus: skus, W: W, D: D, IV: IV, SRC: SRC, WR: WR, EV: EV };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  캐나다 4탭 파서 (2026-10-08 국가 분리) — 대시보드 index.html 의 window.CADATA 와 키 이름을 맞춤
//  원천: Raw_CA_주간 / Raw_CA_창고 / Raw_CA_권역매핑 / Raw_CA_월간_SKU · 미국 값은 읽지 않는다
// ═══════════════════════════════════════════════════════════════════════════════
