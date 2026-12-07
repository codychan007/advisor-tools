// node tests/ps.test.mjs — 保單整理器：遮資料、揀頁、合併、伺服器（假 AI、假 KV）
import core from "../assets/js/ps-core.js";
import { buildRequest, costUSD, parseResponse, monthKey } from "../server/ps-ai.js";
import { handleExtract } from "../functions/api/ps-extract.js";

let fail = 0;
const ok = (c, m) => { console.log((c ? "✅ " : "❌ ") + m); if (!c) fail++; };

// ---------- 遮資料 ----------
const doc = `保單持有人 : CHOI CHIN LONG
受保人：Choi Chin Long
身份證號碼 A123456(7)
電話：9123 4567  電郵 abc.def@gmail.com
通訊地址：九龍旺角彌敦道 123 號
10 樓 A 室
保單編號 U123456789
基本保額 HK$20000000  每年保費 HK$3,900.00
蔡展朗先生`;
const m = core.maskText(doc, ["Choi Chin Long", "蔡展朗"]);
ok(!/CHOI|Choi|蔡展朗/i.test(m.text), "客人英文名、中文名遮咗");
ok(!/A123456/.test(m.text), "身份證遮咗");
ok(!/9123/.test(m.text) && !/gmail/.test(m.text), "電話、電郵遮咗");
ok(!/彌敦道|10 樓/.test(m.text), "地址（連下一行）遮咗");
ok(/U123456789/.test(m.text), "保單編號保留（Cody：保單編號要交 AI）");
ok(/20000000/.test(m.text) && /3,900\.00/.test(m.text), "保額、保費冇被當電話遮");

// ---------- 揀頁 ----------
const pages = [
  { n: 1, text: "封面 保險合約" },
  { n: 2, text: "釋義 本合約內 「意外」指… 定義 Definitions ".repeat(5) },
  { n: 3, text: "保單附表 Policy Schedule 保單編號 U1 生效日期 2026/9/1 基本保額 HK$500,000 每年保費 HK$10,698 繳費年期 10年" },
  { n: 4, text: "一般條款 General Provisions 不保事項 Exclusions ".repeat(5) },
  { n: 5, text: "個人資料收集聲明 Privacy Personal Data ".repeat(5) },
  { n: 6, text: "附加契約 Rider 保額 HK$100,000 保費 HK$1,059 保障至 80歲" },
];
const pick = core.pickPages(pages, "policy");
ok(pick.includes(3) && pick.includes(6) && !pick.includes(2) && !pick.includes(4) && !pick.includes(5), "揀到保單附表同附加契約頁，跳過條款、定義、私隱頁（揀咗 " + pick.join(",") + "）");

// ---------- 點解揀呢頁 ----------
const e3 = core.explainPage(pages[2].text);
ok(e3.hits.includes("保單編號") && e3.hits.includes("保費") && e3.hits.includes("保額") && e3.money === 2 && !e3.misses.length, "附表頁列出命中字眼同金額數目（" + e3.hits.join("、") + "）");
ok(e3.score === core.scorePage(pages[2].text), "explainPage 同 scorePage 分數一樣");
const e4 = core.explainPage(pages[3].text);
ok(e4.misses.includes("條款／不保事項") && !e4.hits.length, "條款頁標為冇用");
ok(core.whyText(e3, true) === "有：保單編號、生效日期、保額、保費、繳費期、保障表（2 個金額）", "揀咗嘅頁寫有咩：" + core.whyText(e3, true));
ok(core.whyText(e4, false) === "條款／不保事項頁，冇自動揀", "條款頁寫冇自動揀：" + core.whyText(e4, false));
ok(core.whyText(null, true) === "圖片頁，要自己判斷", "圖片頁");
ok(core.whyText(core.explainPage("  "), false).startsWith("幾乎冇字"), "冇字頁");
ok(core.whyText(core.explainPage("保單編號 U1 " + "釋義 Definitions ".repeat(3)), true).includes("但似定義頁"), "有用又似條款嘅頁兩樣都講");
const mk = core.maskText("受 保 人 蔡 展 朗 先 生 保 單 編 號 U123456789", ["蔡展朗"]);
ok(!mk.text.includes("蔡") && mk.text.includes("U123456789"), "PDF 有空格嘅中文名都遮到：" + mk.text);
const spaced = core.explainPage("保 單 編 號 U123456 ⽣ 效 ⽇ 期 2026/9/1 基 本 保 額 HK$500,000 每 年 保 費 HK$10,698");
ok(["保單編號", "生效日期", "保額", "保費"].every((h) => spaced.hits.includes(h)), "PDF 抽出嚟有空格／康熙部首嘅字都對到（" + spaced.hits.join("、") + "）");

// ---------- 合併 ----------
const mg = core.merge({ premium: "HK$1" }, { premium: "HK$2", plan: "A" }, { medical: "實報實銷", plan: "B" });
ok(mg.values.premium === "HK$1" && mg.from.premium === "manual", "同事打嘅優先");
ok(mg.values.plan === "A" && mg.from.plan === "doc", "文件優先過產品庫");
ok(mg.values.medical === "實報實銷" && mg.from.medical === "library", "產品庫只補產品欄");
ok(core.missing(mg.values).length === core.FIELDS.filter((f) => !f.optional).length - 3, "未齊嘅欄數啱（備註可以唔填）");
ok(core.productKey("AIA", "「自願醫保睿選計劃」 AVSW") === core.productKey("aia", "自願醫保睿選計劃AVSW"), "產品庫 key 唔理空格、引號、大細楷");

// ---------- 請求 ----------
const req = buildRequest({ kind: "policy", texts: [{ name: "a.pdf", page: 3, text: "保單附表" }], images: [{ media_type: "image/jpeg", data: "QUJD" }], hint: "愛伴航2" });
ok(req.model === "claude-sonnet-5-5" && req.output_config.effort === "low" && req.output_config.format.type === "json_schema", "用 Sonnet 5.5、low effort、JSON schema");
ok(req.fallbacks === "default" && req.betas.includes("server-side-fallback-2026-07-01"), "開咗拒答後備（fallbacks default）");
const sch = req.output_config.format.schema.properties.fields;
ok(!sch.required.includes("owner") && !sch.required.includes("insured") && sch.required.includes("policyNo"), "持有人／受保人唔交 AI；保單編號要");
ok(req.messages[0].content[0].type === "image" && /愛伴航2/.test(req.messages[0].content[1].text), "圖片放文字前面，有 hint");
ok(Math.abs(costUSD({ input_tokens: 1e6, output_tokens: 1e5 }) - 3) < 1e-9, "費用：1M 輸入 + 100k 輸出 = US$3");
ok(parseResponse({ stop_reason: "refusal", content: [] }).error, "拒答有中文錯誤訊息");
ok(/^spend:\d{4}-\d{2}$/.test(monthKey()), "每月 key 格式");

// ---------- 伺服器（假 KV、假 Claude） ----------
function fakeKV() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
}
const reply = (fields) => ({ stop_reason: "end_turn", usage: { input_tokens: 5000, output_tokens: 1000 }, content: [{ type: "text", text: JSON.stringify({ fields, warnings: ["x"] }) }] });
let sent = null;
const fakeClient = (fields) => () => ({ beta: { messages: { create: async (r) => { sent = r; return reply(fields); } } } });
const post = (body) => new Request("https://x/api/ps-extract", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

const kv = fakeKV();
const env = { ANTHROPIC_API_KEY: "test", POLICY_KV: kv, MONTHLY_BUDGET_HKD: "100" };
let r = await handleExtract({ request: post({ kind: "policy", texts: [{ name: "a", page: 1, text: "保單" }] }), env }, fakeClient({ plan: "睿選", premium: "HK$3,900" }));
let j = await r.json();
ok(r.status === 200 && j.fields.premium === "HK$3,900" && j.costHKD > 0, "成功讀取，回傳欄位同費用（HK$" + j.costHKD + "）");
ok(Math.abs(Number(kv.m.get(monthKey())) - (5000 * 2e-6 + 1000 * 10e-6)) < 1e-9, "每月用量記入 KV");

r = await handleExtract({ request: post({ kind: "brochure", texts: [{ name: "b", page: 1, text: "小冊子" }] }), env }, fakeClient({ company: "AIA", plan: "睿選", medical: "實報實銷", coverage: "自願醫保-醫療" }));
j = await r.json();
ok(j.savedToLibrary && kv.m.has("product:" + core.productKey("AIA", "睿選")), "小冊子讀完自動入產品庫");

kv.m.set(monthKey(), String(100 / 7.8 + 0.01));
sent = null;
r = await handleExtract({ request: post({ kind: "policy", texts: [{ name: "a", page: 1, text: "保單" }] }), env }, fakeClient({}));
ok(r.status === 402 && sent === null, "用晒 HK$100 → 唔再叫 AI");

r = await handleExtract({ request: post({ kind: "policy", texts: [] }), env: { POLICY_KV: kv } }, fakeClient({}));
ok(r.status === 503, "未設定 API key → 503 叫同事人手輸入");


// ---------- 複製去我嘅 AI ----------
const pp = core.buildPastePrompt("policy", "愛伴航2", [{ name: "a.pdf", page: 3, text: "保單附表 [客人姓名]" }], 2);
ok(pp.includes(core.RULES) && pp.includes("policyNo：保單編號") && pp.includes("要填嘅計劃：愛伴航2") && pp.includes("2 張已經遮咗") && pp.includes("保單附表 [客人姓名]"), "複製指令有規則、欄位、hint、相片提示、遮好嘅文字");
ok(!pp.includes("owner") && !pp.includes("insured"), "複製指令唔包持有人／受保人");
const r1 = core.parseAIReply('好的，以下係結果：\n```json\n{"fields":{"policyNo":"U1","plan":"愛伴航2","premium":"HK$10,698"},"warnings":["有 1 個附加契約"]}\n```');
ok(!r1.error && r1.fields.plan === "愛伴航2" && r1.warnings.length === 1, "讀到 ```json 包住、前面有字嘅回覆");
ok(!core.parseAIReply('{"policyNo":"U1","premium":"HK$1"}').error, "讀到平鋪（冇 fields）嘅回覆");
ok(core.parseAIReply('{"policyNo":"U1"').error && core.parseAIReply("唔知").error, "唔完整／冇代碼會出中文提示");
ok(!("owner" in core.parseAIReply('{"fields":{"owner":"X","plan":"A"}}').fields), "回覆入面嘅持有人唔會覆蓋同事填嘅");
// ---------- 月繳 → 年繳 ----------
ok(core.annualize("HK$1,234.50", "月") === "HK$14,814.00（月繳 HK$1,234.50 × 12）", "月繳 × 12：" + core.annualize("HK$1,234.50", "月"));
ok(core.annualize("US$500", "季繳") === "US$2,000.00（季繳 US$500.00 × 4）" && core.annualize("US$500", "Semi-annual").startsWith("US$1,000.00"), "季繳 × 4、半年繳 × 2");
ok(core.annualize("HK$3,900", "年") === "HK$3,900.00" && core.annualize("HK$3,900", "") === null && core.annualize("", "月") === null, "年繳照寫；冇繳費形式或金額就唔估");
const af = core.annualFields({ premium: "", premiumModal: "HK$800", payMode: "月繳" });
ok(af.premium === "HK$9,600.00（月繳 HK$800.00 × 12）" && !("premiumModal" in af), "AI 只寫月繳 → 自動填年繳，輔助欄唔入表");
ok(core.annualFields({ premium: "HK$9,000", premiumModal: "HK$800", payMode: "月" }).premium === "HK$9,000", "文件已寫年繳就唔改");
ok(core.annualFields({ premiumModal: "HK$800" }, "月").premium.startsWith("HK$9,600.00"), "繳費形式由同事填都計到");
ok(core.AI_KEYS.includes("premiumModal") && core.buildPastePrompt("policy", "", [], 0).includes("premiumModal：每期保費"), "複製指令有每期保費欄");
ok(buildRequest({ kind: "policy", texts: [] }).output_config.format.schema.properties.fields.required.includes("premiumModal"), "API 請求都有每期保費欄");
// 附加契約：每個一欄
{
  const sp = buildRequest({ kind: "policy", texts: [] }).output_config.format.schema;
  ok(sp.required.includes("riders") && sp.properties.riders.items.required.includes("plan") && !sp.properties.riders.items.required.includes("policyNo"), "保單 API 要 AI 逐個列附加契約（保單編號跟主計劃）");
  ok(!buildRequest({ kind: "brochure", texts: [] }).output_config.format.schema.properties.riders, "產品小冊子唔使附加契約");
  ok(core.buildPastePrompt("policy", "", [], 0).includes('"riders":[') && !core.buildPastePrompt("brochure", "", [], 0).includes('"riders":['), "複製指令有 riders 格式（小冊子冇）");
  const rr = core.parseAIReply('{"fields":{"plan":"愛伴航2"},"riders":[{"plan":"附加意外","premium":"HK$100","policyNo":"X"},{"plan":""},"壞"]}');
  ok(rr.riders.length === 1 && rr.riders[0].plan === "附加意外" && !("policyNo" in rr.riders[0]), "讀到附加契約，冇名嘅唔要");
  ok(core.parseAIReply('{"fields":{"plan":"A"}}').riders.length === 0, "冇 riders 都唔會出錯");
  ok(parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: '{"fields":{"plan":"A"},"riders":[{"plan":"R"}],"warnings":[]}' }] }).riders[0].plan === "R", "API 回覆讀到附加契約");
}
// ---------- 認產品（產品比較資料 data/compare/ps-index.json） ----------
{
  const { readFileSync } = await import("node:fs");
  const I = JSON.parse(readFileSync(new URL("../data/compare/ps-index.json", import.meta.url), "utf8"));
  const pick = (q) => core.matchProduct(I, q).pick?.label || null;
  const cands = (q) => core.matchProduct(I, q).candidates.map((c) => c.label);
  ok(pick({ company: "友邦", plan: "進泰安心危疾保險計劃 2" }) === "「進泰安心」危疾保險計劃2", "名寫法唔同（冇「」、II／2、空格）都自動認到");
  ok(pick({ company: "AIA", plan: "x", text: "認可產品編號 F00022-01-000-03" }) === "AIA自願醫保靈活計劃・普通房", "自願醫保認可編號一定認到選項");
  ok(pick({ company: "AIA", plan: "AIA自願醫保靈活計劃" }) === null && cands({ company: "AIA", plan: "AIA自願醫保靈活計劃" }).length === 3, "自願醫保淨係寫計劃名：俾同事揀 3 個病房選項");
  ok(pick({ company: "中銀人壽", plan: "摯守護危疾保險計劃" }) === null && cands({ company: "中銀人壽", plan: "摯守護危疾保險計劃" }).includes("摯守護危疾保險計劃（舊版）"), "新舊版同名：唔自動認，俾同事揀");
  ok(pick({ company: "AIA", plan: "自願醫保睿選計劃 AVSW" }) === "AIA自願醫保睿選計劃", "名尾計劃代號、名前公司名唔影響");
  ok(pick({ company: "Prudential", plan: "PRUHealth Critical Illness Extended Care Insurance Plan III" }) === "危疾加護保險計劃 III", "英文名都認到，唔會撈亂 II／III");
  ok(pick({ company: "", plan: "危疾保" }) === null, "太短太普通嘅名唔會亂認");
  ok(pick({ company: "Manulife", plan: "加裕智倍保" }) === null, "公司唔啱就唔自動認");
  ok(pick({ company: "AIA", plan: "Some Unknown Savings Plan" }) === null && !cands({ company: "AIA", plan: "Some Unknown Savings Plan" }).length, "比較資料冇嘅產品：乜都唔認");
  const r = core.matchProduct(I, { company: "宏利", plan: "活耀人生危疾保2(加強版)" });
  ok(r.pick?.label === "活耀人生危疾保2（加強版）" && r.pick.fill.coverage, "（加強版）唔會同普通版撈亂，有預填保障類型");
  const ex = core.matchProduct(I, { company: "AIA", plan: "「進泰安心」危疾保險計劃2", exclude: r.pick && I.items.find((i) => i.label === "「進泰安心」危疾保險計劃2").id, list: true });
  ok(!ex.pick && !ex.candidates.some((c) => c.label === "「進泰安心」危疾保險計劃2"), "撳「唔係呢個」：列其他，唔再出返同一個");
  ok(core.findInText(I, "保單附表 計劃名稱：「進泰安心」危疾保險計劃2 基本計劃")?.label === "「進泰安心」危疾保險計劃2", "AI 讀之前喺文件文字認到產品");
  const old = I.items.find((i) => i.src === "old" && i.seen);
  ok(old && old.status && old.fill.coverage && !("medical" in old.fill), "已停售產品淨係預填保障類型（冇保障細節）");
  ok(buildRequest({ kind: "policy", texts: [], facts: core.factsNote(I.items[0]) }).messages[0].content.at(-1).text.includes("參考（由產品比較資料"), "API 請求有產品參考");
  ok(core.buildPastePrompt("policy", "", [], 0, core.factsNote(I.items[0])).includes("填欄仍然要以文件為準"), "複製指令有產品參考，並提醒以文件為準");
}
process.exit(fail ? 1 : 0);
