/* 退休收入規劃：計數核心（GF 環宇盈活、優悅年金、長生津）。瀏覽器：window.RetireCalc；Node 測試：require()
   GF 計法由 iPGS 報價逐年拆解出嚟（retire-ipgs-data/），同 iPGS 逐元對過：
   - 基本金額 = 向上捨入（保費 ÷ 折扣率）；折扣按保費分級（premiumThresholds）
   - 保證現金價值 = 四捨五入（g_t × B / 1000）
   - 復歸紅利 face_t = face_{t-1} × (1 + 複息) + 單息 × B   （第 3 年起；率見 model.rb）
   - 終期分紅 = 四捨五入（τ_t × (B + face) / 1000）；τ 按級別；基本金額一經提取減少，之後用最低級別 τ
   - 提取 W（年終）：先用復歸紅利（每 1 元紅利現金帶走 τ/1000 元終期分紅），唔夠再按比例 f 減基本金額
   - 四捨五入：.5 向上；內部基本金額保留小數 */
(function (root) {
  "use strict";
  function R(x) { return Math.floor(x + 0.5 + 1e-9); }

  function bandRate(model, premium10) {        // premium10 = 一次過保費，或 5 年繳每年保費 × 10
    var r = 1.0, t = model.premiumThresholds;
    Object.keys(t).forEach(function (k) { if (premium10 >= t[k] && +k < r) r = +k; });
    return r;
  }

  /* pay: "single" | "p5"；premium = 一次過保費，或 5 年繳每年保費 */
  function gfBasic(model, pay, premium) {
    var p10 = pay === "p5" ? premium * 10 : premium;
    var rate = bandRate(model, p10);
    var basic = Math.ceil(p10 / rate - 1e-9);
    var annual = pay === "p5" ? Math.round(basic * rate / 10 * 100) / 100 : Math.round(basic * rate * 100) / 100;
    return { basic: basic, rate: rate, premium: annual, total: pay === "p5" ? annual * 5 : annual, years: pay === "p5" ? 5 : 1 };
  }

  /* 已繳保費總額（減基本金額之後）：當時基本金額 × 當時級別折扣率（按基本金額分級） */
  function paidOf(model, pay, B, n) {
    var r = 1.0;
    model.bands.forEach(function (x) { if (B >= x.minBasic) r = x.rate; });
    return pay === "p5" ? Math.round(B * r / 10 * 100) / 100 * n : B * r;
  }

  function rbp(model, y) { var p = null; model.rb.forEach(function (x) { if (y >= x.from) p = x; }); return p; }

  /* 逐年：withdraw = {start: 保單年度, end: 保單年度, amount: 每年美元} 或 null
     回傳 [{y, paid, W, basic, gcv, rb, tb, total}] ；W = 實際提取；ended = 因基本金額太低一次過退保 */
  function gfProject(model, pay, premium, withdraw, years) {
    var m = model[pay];
    var b = gfBasic(model, pay, premium);
    var B = b.basic, B0 = b.basic, face = 0, reduced = false, out = [];
    var band = String(b.rate);
    var tauOf = function (y) { var t = m.tau[reduced ? "1" : band] || m.tau["1.0"] || m.tau["1"]; return t[y]; };
    years = years || 60;
    for (var y = 1; y <= years; y++) {
      if (m.gcv[y] == null || tauOf(y) == null) break;
      var p = rbp(model, y);
      face = p ? face * (1 + p.compound) + p.simple * B : 0;
      var g = m.gcv[y] / 1000, th = tauOf(y) / 1000;
      var W = 0, ended = false;
      if (withdraw && y >= withdraw.start && y <= withdraw.end && withdraw.amount > 0) {
        W = withdraw.amount;
        var faceBefore = face;
        var per = 1 + th, xf = Math.min(face, W / per);
        face -= xf;
        var rest = W - xf * per;
        if (rest > 1e-9) {
          var nb = B * (1 - rest / (B * (g + th)));
          if (nb < model.minBasic) {             // 基本金額太低：iPGS 會將剩餘價值一次過提晒
            W = R(g * B + faceBefore + th * (B + faceBefore));
            B = 0; face = 0; ended = true;
          } else { B = nb; reduced = true; }
        }
      }
      var th2 = tauOf(y);
      var paidTotal = reduced ? paidOf(model, pay, B, Math.min(y, b.years)) : Math.min(y, b.years) * b.premium;
      var row = { y: y, paid: R(Math.round(paidTotal * 100) / 100), W: R(W), basic: R(B), gcv: R(m.gcv[y] * B / 1000), rb: R(face), tb: R(th2 * (B + face) / 1000), ended: ended };
      row.total = R(m.gcv[y] * B / 1000 + face + th2 * (B + face) / 1000);
      out.push(row);
      if (ended) break;
    }
    return { basic: b, rows: out };
  }

  // 優悅年金：annuity.json 係每 US$100,000 嘅 iPGS 數字，按保費比例計
  // 回傳 rows：[年度, 已繳, 保證入息, 非保證入息, 合計入息, 保證現金價值, 終期紅利, 退保發還]
  function annuityProject(data, kind, sex, age, prem) {
    var tab = ((data[kind] || {})[sex] || {})[String(age)];
    if (!tab) return null;
    var k = prem / data.per;
    var monthly = Math.round(tab.monthly * k * 100) / 100;
    var rows = tab.rows.map(function (r) {
      var g = R(r[2] * k), ng = R(r[3] * k), cv = R(r[5] * k), tb = R(r[6] * k);
      return [r[0], prem, g, ng, R(r[2] * k + r[3] * k), cv, tb, R(r[5] * k + r[6] * k)];   // 退保發還 = 未進位相加再進位（同 iPGS）
    });
    return { monthly: monthly, rows: rows };
  }

  var api = { R: R, bandRate: bandRate, gfBasic: gfBasic, gfProject: gfProject, annuityProject: annuityProject };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.RetireCalc = api;
})(this);
