// 退休收入規劃：GF 計數同 iPGS 報價逐元一樣（數字由 2026-12-05 iPGS 報價抄錄，只係幾行做標準答案）
// node tests/retire.test.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const C = require("../assets/js/retire-calc.js");
const M = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "retire", "gf-model.json"), "utf8"));
let n = 0;

// 保費 → 基本金額（折扣分級）
for (const [pay, prem, basic] of [["single", 20000, 20000], ["single", 34999, 34999], ["single", 35000, 35354], ["single", 74249, 74999], ["single", 74250, 75381],
  ["single", 100000, 101523], ["single", 1000000, 1027750], ["single", 2000000, 2061856], ["p5", 20000, 203666], ["p5", 12345, 125330]]) {
  assert.strictEqual(C.gfBasic(M, pay, prem).basic, basic, pay + " " + prem); n++;
}

// [保單年度, 已繳保費總額, 提取, 提取後基本金額, 保證現金價值, 復歸紅利, 終期分紅, 退保發還]
const CASES = [
  { pay: "single", prem: 37350, age: 58, start: 5, amount: 2241, rows: [[1,37351,0,37728,20864,0,0,20864],[5,36522,2241,36891,22131,0,16859,38990],[6,35005,2241,35359,21219,0,19766,40985],[20,19329,2241,19328,19947,0,37053,57000],[42,11157,2241,11157,12336,0,121761,134096]] },
  { pay: "single", prem: 1234567, age: 55, start: 10, amount: 74074, rows: [[10,1234568,74074,1268826,870288,36801,1064086,1971175],[11,1233092,74074,1267309,920827,0,1108896,2029722],[30,779315,74074,798479,839600,0,3853458,4693058],[45,682247,74074,699024,779761,0,9232705,10012466]] },
  { pay: "single", prem: 15000, age: 68, start: 5, amount: 900, rows: [[5,14659,900,14659,8794,0,6699,15493],[20,7598,900,7598,7841,0,14565,22406],[21,0,24193,0,0,0,0,0]] },
  { pay: "p5", prem: 12345, age: 57, start: 6, amount: 3704, rows: [[5,61725,0,125330,17296,3091,8347,28734],[6,61725,3704,125330,22810,1084,26168,50062],[30,20765,3704,41950,21143,0,86207,107350],[43,15057,3704,30114,16132,0,153129,169261]] },
  { pay: "p5", prem: 33000, age: 60, start: 7, amount: 6600, rows: [[7,165000,6600,337079,75843,8644,75022,159509],[8,165000,6600,337079,97753,6081,74466,178300],[40,99869,6600,203399,108167,0,848579,956747]] },
  // 超過 6%：46 歲女、一次過 72,500、第 16 年起每年 10%（iPGS 2026-12-05）
  { pay: "single", prem: 72500, age: 46, start: 16, amount: 7250, rows: [[16,72501,7250,73233,73233,2123,93064,168420],[17,71669,7250,72393,74050,0,99540,173590],[30,47270,7250,47748,50207,0,230431,280637],[54,34739,7250,35090,40041,0,810645,850686]] },
];
for (const c of CASES) {
  const r = C.gfProject(M, c.pay, c.prem, { start: c.start, end: 100 - c.age, amount: c.amount }, 100 - c.age);
  const by = {}; r.rows.forEach(x => by[x.y] = x);
  for (const e of c.rows) {
    const s = by[e[0]];
    assert.ok(s, c.prem + " 第 " + e[0] + " 年冇數");
    assert.deepStrictEqual([s.y, s.paid, s.W, s.basic, s.gcv, s.rb, s.tb, s.total], e, c.pay + " " + c.prem + " 第 " + e[0] + " 年");
    n++;
  }
}

// 優悅年金：隨機保費同 iPGS 報價一樣（[年度, 已繳, 保證入息, 非保證入息, 合計, 保證現金價值, 終期紅利, 退保發還]）
const AN = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "retire", "annuity.json"), "utf8"));
for (const c of [
  { kind: "immediate", sex: "M", age: 60, prem: 123456, monthly: 432.10, rows: [[1, 123456, 5185, 0, 5185, 59151, 0, 59151], [10, 123456, 5185, 2963, 8148, 48073, 22099, 70171]] },
  { kind: "deferred", sex: "F", age: 45, prem: 87650, monthly: 311.16, rows: [[1, 87650, 0, 0, 0, 44140, 0, 44140], [10, 87650, 3734, 2188, 5922, 47129, 21387, 68515]] },
  { kind: "immediate", sex: "F", age: 58, prem: 1234567, monthly: 4000, rows: [[1, 1234567, 48000, 0, 48000, 597197, 0, 597197], [10, 1234567, 48000, 28296, 76296, 516716, 224691, 741407]] },
]) {
  const r = C.annuityProject(AN, c.kind, c.sex, c.age, c.prem);
  assert.strictEqual(r.monthly, c.monthly, "年金每月 " + c.prem); n++;
  for (const e of c.rows) { assert.deepStrictEqual(r.rows.find(x => x[0] === e[0]), e, "年金 " + c.prem + " 第 " + e[0] + " 年"); n++; }
}

// 長生津資料
const O = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "retire", "oala.json"), "utf8"));
assert.strictEqual(O.monthly, 4345); assert.ok(O.singleStatuses.includes("separated")); n += 2;
console.log("retire.test.js：" + n + " 項全部通過");
