// 국내 종목 옵션 코드 목록 — 한국투자 공개 종목마스터(주식선물옵션, 키 불필요) → data/stock-options.json
//   portfolio-web 종목정보 창 '옵션' 칸이 이 코드로 한투 현재가 조회를 행사가마다 부른다(사용자 2026-12-17 "종목별로 종목정보에서").
//   줄 모양: 구분|단축코드|표준코드|이름(… C 202701   130,000(  10))|…|행사가(8자리)|…|기초자산코드|기초자산명
//   구분 5 = 콜, 6 = 풋(실측: 삼성전자 B… 콜 / C… 풋, 같은 행사가 번호).
//   실패하면 어제 파일 그대로(빈 값으로 덮지 않는다).
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const OUT = path.join(DATA_DIR, "stock-options.json");
const URL = "https://new.real.download.dws.co.kr/common/master/fo_stk_code_mts.mst.zip";

const resp = await fetch(URL, { signal: AbortSignal.timeout(60_000) });
if (!resp.ok) throw new Error(`마스터 HTTP ${resp.status}`);
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "fo-"));
const zip = path.join(tmp, "fo.zip");
await fs.writeFile(zip, Buffer.from(await resp.arrayBuffer()));
const raw = execFileSync("unzip", ["-p", zip], { maxBuffer: 64 * 1024 * 1024 });
await fs.rm(tmp, { recursive: true, force: true });
const text = new TextDecoder("euc-kr").decode(raw);

// items[기초자산코드] = { name, mult, months: { "202701": [[행사가, 콜코드, 풋코드], …] } }
const items = {};
let n = 0;
for (const line of text.split(/\r?\n/)) {
  const c = line.split("|");
  if (c.length < 9 || (c[0] !== "5" && c[0] !== "6")) continue;
  const code = c[1].trim(), under = c[7].trim(), uname = c[8].trim();
  const m = c[3].match(/\s([CP])\s+(\d{6})\s+[\d,.]+\(\s*(\d+)\)/);
  const k = Number(c[5]);
  if (!m || !/^[\dA-Za-z]{6}$/.test(under) || !(k > 0)) continue;
  const it = (items[under] ??= { name: uname, mult: Number(m[3]) || 10, months: {} });
  const rows = (it.months[m[2]] ??= {});
  const row = (rows[k] ??= [k, "", ""]);
  row[m[1] === "C" ? 1 : 2] = code;
  n++;
}
for (const it of Object.values(items)) {
  for (const [mo, rows] of Object.entries(it.months)) it.months[mo] = Object.values(rows).sort((a, b) => a[0] - b[0]);
}
const cnt = Object.keys(items).length;
if (cnt < 10 || n < 1000) throw new Error(`종목 옵션이 너무 적다(종목 ${cnt}·계약 ${n}) — 어제 파일 유지`);
await fs.writeFile(OUT, JSON.stringify({ meta: { builtAt: new Date().toISOString(), source: "KIS fo_stk_code_mts.mst" }, items }));
console.log(`stock-options: 종목 ${cnt} · 계약 ${n}`);
