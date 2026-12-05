/* 退休收入規劃（/retire/）：畫面。計數：retire-calc.js；數據：data/retire/*.json */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var D = {}, last = null;
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
             set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function n0(v) { return v == null || isNaN(v) ? "–" : Math.round(v).toLocaleString("en-HK"); }
  function usd(v) { return "US$" + n0(v); }
  function hkd(v) { return "HK$" + n0(v); }
  function usd2(v) { return "US$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function val(id) { return +$(id).value || 0; }
  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  /* ---------- GF ---------- */
  function calcGF() {
    if (!$("gfOn").checked) return null;
    var age = val("age"), pay = $("gfPay").value, prem = val("gfPrem"), start = Math.max(1, Math.round(val("gfStart"))), pct = Math.min(10, Math.max(0, val("gfPct")));
    var b = RetireCalc.gfBasic(D.gf, pay, prem);
    var amount = Math.round(b.total * pct / 100);
    var maxY = Math.min(60, 100 - age);
    var withRes = RetireCalc.gfProject(D.gf, pay, prem, pct > 0 ? { start: start, end: maxY, amount: amount } : null, maxY);
    var noRes = RetireCalc.gfProject(D.gf, pay, prem, null, maxY);
    return { age: age, pay: pay, prem: prem, start: start, pct: pct, amount: amount, basic: b, rows: withRes.rows, plain: noRes.rows, maxY: maxY };
  }

  function renderGF(g) {
    $("gfPremLbl").textContent = $("gfPay").value === "p5" ? "每年保費（美元，交 5 年）" : "保費（美元）";
    if (!g) { $("gfResult").innerHTML = ""; $("gfHint").textContent = ""; return; }
    var fx = val("fx") || 7.8;
    $("gfHint").textContent = "基本金額 US$" + n0(g.basic.basic) + "（保費折扣率 " + g.basic.rate.toFixed(3) + "）· 總保費 " + usd(g.basic.total) + " · 每年提取 " + usd(g.amount) + "（" + g.pct + "%）";
    var cum = 0, payback = null, endRow = null, rows = g.rows;
    rows.forEach(function (r) { cum += r.W; r.cum = cum; if (payback == null && cum >= g.basic.total && r.W) payback = r; if (r.ended) endRow = r; });
    var lastRow = rows[rows.length - 1];
    var at = function (a) { return rows.filter(function (r) { return g.age + r.y === a; })[0]; };
    var h = "<div class='rt-kpis'>" +
      "<div class='rt-kpi'><small>每年提取</small><b>" + usd(g.amount) + "</b><em>" + hkd(g.amount * fx) + "</em></div>" +
      "<div class='rt-kpi'><small>每月（每年 ÷ 12）</small><b>" + usd(g.amount / 12) + "</b><em>" + hkd(g.amount * fx / 12) + "</em></div>" +
      "<div class='rt-kpi'><small>由幾歲開始</small><b>" + (g.age + g.start) + " 歲</b><em>第 " + g.start + " 個保單年度終結</em></div>" +
      "<div class='rt-kpi'><small>攞返全部保費</small><b>" + (payback ? (g.age + payback.y) + " 歲" : "–") + "</b><em>" + (payback ? "累計 " + usd(payback.cum) : "未攞返") + "</em></div>" +
      "<div class='rt-kpi'><small>" + (g.age + lastRow.y) + " 歲時剩餘價值</small><b>" + usd(lastRow.total) + "</b><em>累計提取 " + usd(lastRow.cum) + "</em></div></div>";
    if (endRow) h += "<p class='rt-bad'>⚠ 第 " + endRow.y + " 年（" + (g.age + endRow.y) + " 歲）基本金額會跌穿最低要求，iPGS 會將剩餘價值 " + usd(endRow.W) + " 一次過提晒，保單終止。可以減少提取 % 或者遲啲開始。</p>";
    h += "<div class='table-wrap rt-table-wrap'><table class='rt-table'><thead><tr><th>保單年度</th><th>歲數</th><th>每年提取</th><th>每月</th><th>累計提取</th><th>提取後退保價值</th><th>唔提取嘅退保價值</th></tr></thead><tbody>";
    rows.forEach(function (r, i) {
      var p = g.plain[i];
      var mark = r.W && (r.y === g.start || (g.age + r.y) % 5 === 0) ? " class='mark'" : "";
      h += "<tr" + mark + "><td>" + r.y + "</td><td>" + (g.age + r.y) + "</td><td>" + (r.W ? usd(r.W) : "–") + "</td><td>" + (r.W ? usd(r.W / 12) : "–") + "</td><td>" + (r.cum ? usd(r.cum) : "–") + "</td><td>" + usd(r.total) + "</td><td>" + (p ? usd(p.total) : "–") + "</td></tr>";
    });
    h += "</tbody></table></div><p class='rt-note'>退保價值 = 保證現金價值 + 復歸紅利 + 終期分紅（後兩項非保證，預期情景）。按 iPGS「以相同提取金額提取／減少基本金額」計法，金額以美元計。</p>";
    $("gfResult").innerHTML = h;
  }

  /* ---------- 優悅年金（EBAP）：每 US$100,000 嘅 iPGS 數字按保費比例 ---------- */
  function calcAnnuity() {
    if (!$("anOn").checked || !D.annuity) return null;
    var age = val("age"), kind = $("anKind").value, prem = val("anPrem"), fx = val("fx") || 7.8;
    var tab = ((D.annuity[kind] || {})[$("sex").value] || {})[String(age)];
    if (!tab) return { error: age < D.annuity.minAge || age > D.annuity.maxAge ? "優悅年金投保年齡 " + D.annuity.minAge + "–" + D.annuity.maxAge + " 歲" : "呢個年齡未有數據" };
    if (!(prem >= (D.annuity.minPremium || 25000))) return { error: "優悅年金最低整付保費 US$" + (D.annuity.minPremium || 25000).toLocaleString() };
    var p = RetireCalc.annuityProject(D.annuity, kind, $("sex").value, age, prem);
    var monthly = p.monthly;
    var rows = p.rows.map(function (r) { return { y: r[0], gIncome: r[2], ngIncome: r[3], income: r[4], surrender: r[7] }; });
    var firstPay = rows.filter(function (r) { return r.gIncome > 0; })[0];
    return { kind: kind, prem: prem, monthly: monthly, monthlyHKD: monthly * fx, premiumHKD: prem * fx, rows: rows, startY: firstPay ? firstPay.y : 1, age: age };
  }
  function renderAnnuityForm() {
    if (!D.annuity) { $("anForm").innerHTML = "<p class='rt-warn'>優悅年金數據收集中，暫時未計入。</p>"; return; }
    $("anForm").innerHTML = "<div class='rt-form'><label>整付保費（美元）<input type='number' id='anPrem' min='25000' step='1000' value='100000' inputmode='numeric'></label>" +
      "<label>年金類別<select id='anKind'><option value='immediate'>即期（儲蓄期 0 年）</option><option value='deferred'>延期（儲蓄期 5 年）</option></select></label></div><div id='anResult'></div>";
  }
  function renderAnnuity(an) {
    var box = $("anResult"); if (!box) return;
    if (!an) { box.innerHTML = ""; return; }
    if (an.error) { box.innerHTML = "<p class='rt-bad'>" + esc(an.error) + "</p>"; return; }
    var fx = val("fx") || 7.8, last = an.rows[an.rows.length - 1];
    var h = "<div class='rt-kpis'><div class='rt-kpi'><small>保證每月入息</small><b>" + usd2(an.monthly) + "</b><em>" + hkd(an.monthlyHKD) + "</em></div>" +
      "<div class='rt-kpi'><small>保證每年入息</small><b>" + usd(an.monthly * 12) + "</b><em>" + hkd(an.monthly * 12 * fx) + "</em></div>" +
      "<div class='rt-kpi'><small>開始派息</small><b>第 " + an.startY + " 年</b><em>" + (an.age + an.startY) + " 歲（終身派發）</em></div></div>";
    h += "<div class='table-wrap'><table class='rt-table'><thead><tr><th>保單年度</th><th>歲數</th><th>保證入息（年）</th><th>非保證入息（年）</th><th>合計（年）</th><th>約每月</th><th>退保發還</th></tr></thead><tbody>" +
      an.rows.map(function (r) { return "<tr><td>" + r.y + "</td><td>" + (an.age + r.y) + "</td><td>" + usd(r.gIncome) + "</td><td>" + usd(r.ngIncome) + "</td><td>" + usd(r.income) + "</td><td>" + usd(r.income / 12) + "</td><td>" + usd(r.surrender) + "</td></tr>"; }).join("") +
      "</tbody></table></div><p class='rt-note'>年份同 iPGS 建議書一樣只列重點年度；非保證入息同終期紅利按預期情景，可高可低。長生津會將年金派發計入每月入息。</p>";
    box.innerHTML = h;
  }

  /* ---------- 長生津 ---------- */
  function calcOALA(g, an) {
    var O = D.oala, fx = val("fx") || 7.8;
    var single = O.singleStatuses.indexOf($("marital").value) >= 0;
    var lim = single ? O.limits.single : O.limits.couple;
    var age = val("age");
    var gfHKD = g ? g.basic.total * fx : 0;
    var anHKD = an ? an.premiumHKD : 0;
    var assetsAfter = Math.max(0, val("assets") - gfHKD - anHKD);
    var income = val("income") + (an ? an.monthlyHKD : 0);
    var okIncome = income <= lim.income, okAssets = assetsAfter <= lim.assets, okAge = age >= O.minAge;
    return { single: single, lim: lim, assetsBefore: val("assets"), assetsAfter: assetsAfter, income: income, okIncome: okIncome, okAssets: okAssets,
             okAge: okAge, eligible: okIncome && okAssets, monthly: okIncome && okAssets ? O.monthly : 0, fromAge: Math.max(age, O.minAge) };
  }
  function renderOALA(o) {
    var O = D.oala;
    var h = "<div class='rt-kpis'>" +
      "<div class='rt-kpi'><small>審查</small><b>" + (o.single ? "單身限額" : "夫婦限額") + "</b><em>入息 ≤ " + hkd(o.lim.income) + "／資產 ≤ " + hkd(o.lim.assets) + "</em></div>" +
      "<div class='rt-kpi'><small>每月入息（計年金）</small><b class='" + (o.okIncome ? "rt-ok" : "rt-bad") + "'>" + hkd(o.income) + "</b><em>" + (o.okIncome ? "✓ 未超過" : "✗ 超過上限") + "</em></div>" +
      "<div class='rt-kpi'><small>放入保險後嘅資產</small><b class='" + (o.okAssets ? "rt-ok" : "rt-bad") + "'>" + hkd(o.assetsAfter) + "</b><em>原本 " + hkd(o.assetsBefore) + (o.okAssets ? " · ✓ 未超過" : " · ✗ 超過上限") + "</em></div>" +
      "<div class='rt-kpi'><small>長生津</small><b class='" + (o.eligible ? "rt-ok" : "rt-bad") + "'>" + (o.eligible ? hkd(O.monthly) + "／月" : "未符合") + "</b><em>" + (o.okAge ? "已滿 65 歲" : o.fromAge + " 歲起可申請") + "</em></div></div>";
    h += "<ul class='rt-note'>" + O.rules.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "<li>金額同限額由 " + esc(O.effective) + " 起生效；最終以社署審批為準。</li></ul>";
    $("oala").innerHTML = h;
  }

  /* ---------- 合計 ---------- */
  function renderSummary(g, an, o) {
    var fx = val("fx") || 7.8, spend = val("spend");
    var items = [["長生津", o.monthly], ["GF 提取", g ? g.amount * fx / 12 : 0], ["優悅年金", an ? an.monthlyHKD : 0], ["其他入息", val("income")]];
    var tot = items.reduce(function (a, x) { return a + x[1]; }, 0);
    var h = "<table class='rt-sum'><thead><tr><th>來源</th><th>每月（港元）</th><th>每年（港元）</th></tr></thead><tbody>" +
      items.map(function (x) { return "<tr><td>" + x[0] + "</td><td>" + hkd(x[1]) + "</td><td>" + hkd(x[1] * 12) + "</td></tr>"; }).join("") +
      "</tbody><tfoot><tr><td>合計</td><td>" + hkd(tot) + "</td><td>" + hkd(tot * 12) + "</td></tr></tfoot></table>";
    if (spend) h += "<p>每月開支 " + hkd(spend) + " → " + (tot >= spend ? "<span class='rt-ok'>每月有餘 " + hkd(tot - spend) + "</span>" : "<span class='rt-bad'>每月仲差 " + hkd(spend - tot) + "</span>") + "</p>";
    var money = (g ? g.basic.total * fx : 0) + (an ? an.premiumHKD : 0);
    var planMonthly = (g ? g.amount * fx / 12 : 0) + (an ? an.monthlyHKD : 0);
    if (money && planMonthly) {
      var yrs = money / (planMonthly * 12), yrsInf = 0, left = money, need = planMonthly * 12;
      while (left >= need && yrsInf < 60) { left -= need; need *= 1.03; yrsInf++; }
      h += "<p class='rt-note'>對照：同一筆錢 " + hkd(money) + " 放銀行自己每月攞 " + hkd(planMonthly) + "，大約 <b>" + yrs.toFixed(1) + " 年</b>用晒（未計利息）；如果每年開支跟通脹加 3%，大約 <b>" + yrsInf + " 年</b>用晒。</p>";
    }
    $("summary").innerHTML = h;
    return { items: items, tot: tot };
  }

  function run() {
    var g = null;
    try { g = calcGF(); } catch (e) { $("gfResult").innerHTML = "<p class='rt-bad'>計算出錯：" + esc(e.message) + "</p>"; }
    var an = calcAnnuity();
    renderGF(g); renderAnnuity(an);
    if (an && an.error) an = null;
    var o = calcOALA(g, an); renderOALA(o);
    last = { g: g, an: an, o: o, s: renderSummary(g, an, o) };
  }

  function makePdf() {
    if (!last || !window.html2canvas || !window.FundPdf) return;
    $("pdfMsg").textContent = "整緊 PDF…";
    var g = last.g, o = last.o, fx = val("fx") || 7.8;
    var showC = $("pdfContact").checked && ($("pdfName").value || $("pdfTel").value);
    var h = "<div class='rt-report'><div class='rt-rep-head'><div><h1>退休收入規劃</h1><p>客戶 " + val("age") + " 歲 · " + (o.single ? "單身" : "夫婦") + "</p></div><div style='text-align:right;font-size:11px'>" + today() + (showC ? "<br>" + esc($("pdfName").value) + " " + esc($("pdfTel").value) : "") + "</div></div>";
    h += "<h3>每月／每年收入</h3><table><thead><tr><th>來源</th><th>每月（港元）</th><th>每年（港元）</th></tr></thead><tbody>" + last.s.items.map(function (x) { return "<tr><td>" + x[0] + "</td><td>" + hkd(x[1]) + "</td><td>" + hkd(x[1] * 12) + "</td></tr>"; }).join("") + "<tr><td><b>合計</b></td><td><b>" + hkd(last.s.tot) + "</b></td><td><b>" + hkd(last.s.tot * 12) + "</b></td></tr></tbody></table>";
    if (g) {
      h += "<h3>GF 環宇盈活：" + (g.pay === "p5" ? "每年 " + usd(g.prem) + " × 5 年" : "一次過 " + usd(g.prem)) + "，第 " + g.start + " 年起每年提取 " + usd(g.amount) + "（約每月 " + usd(g.amount / 12) + "）</h3>";
      h += "<table><thead><tr><th>歲數</th><th>每年提取</th><th>累計提取</th><th>提取後退保價值</th></tr></thead><tbody>" +
        g.rows.filter(function (r) { return r.y === g.start || (g.age + r.y) % 5 === 0 || r.ended; }).map(function (r) { return "<tr><td>" + (g.age + r.y) + "</td><td>" + (r.W ? usd(r.W) : "–") + "</td><td>" + (r.cum ? usd(r.cum) : "–") + "</td><td>" + usd(r.total) + "</td></tr>"; }).join("") + "</tbody></table>";
    }
    h += "<h3>長生津</h3><p>" + (o.eligible ? "初步符合資格，每月 " + hkd(o.monthly) + "（" + o.fromAge + " 歲起）" : "按輸入資料暫未符合（入息／資產上限）") + "。保險現金價值唔計資產；年金派發計入息。</p>";
    h += "<div class='rt-rep-disc'><p>以上 GF 數字按友邦 iPGS 報價計法估算（預期情景，紅利及終期分紅非保證），一切以正式建議書為準。長生津資格以社會福利署審批為準。</p><p>投資涉及風險；只供參考，並非投資建議。</p></div></div>";
    var host = $("reportHost"); host.innerHTML = h;
    window.html2canvas(host.firstChild, { scale: 2, backgroundColor: "#ffffff", logging: false }).then(function (c) {
      window.FundPdf.download(window.FundPdf.fromCanvas(c, 0.9), "退休收入規劃-" + today() + ".pdf"); $("pdfMsg").textContent = "已下載"; host.innerHTML = "";
    }).catch(function (e) { $("pdfMsg").textContent = "PDF 出錯：" + e.message; });
  }

  Promise.all([getJSON("/data/retire/gf-model.json"), getJSON("/data/retire/oala.json"), getJSON("/data/retire/annuity.json").catch(function () { return null; })])
    .then(function (r) {
      D.gf = r[0]; D.oala = r[1]; D.annuity = r[2];
      $("dataInfo").textContent = "GF：按 iPGS 報價計法（" + (D.gf.source || "") + "）· 長生津：每月 HK$" + D.oala.monthly.toLocaleString() + "（" + D.oala.effective + " 起）· 只供同事內部參考";
      renderAnnuityForm();
      $("anOn").checked = !!D.annuity;
      document.querySelectorAll("input,select").forEach(function (el) { if (!/^pdf/.test(el.id)) el.addEventListener("input", run); el.addEventListener("change", run); });
      $("pdfName").value = LS.get("rt.name") || ""; $("pdfTel").value = LS.get("rt.tel") || ""; $("pdfContact").checked = LS.get("rt.show") === "1";
      $("pdfName").onchange = function () { LS.set("rt.name", $("pdfName").value); };
      $("pdfTel").onchange = function () { LS.set("rt.tel", $("pdfTel").value); };
      $("pdfContact").onchange = function () { LS.set("rt.show", $("pdfContact").checked ? "1" : "0"); };
      $("pdfBtn").onclick = makePdf;
      run();
    }).catch(function (e) { $("dataInfo").textContent = "載入數據失敗：" + e.message; });
})();
