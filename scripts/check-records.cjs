const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const ts = require("typescript");
const { createClient } = require("@supabase/supabase-js");

const root = path.resolve(__dirname, "..");
function load(file, overrides = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  // ExcelJS checks arrays with instanceof; run in the same realm as its module.
  const execute = vm.compileFunction(outputText, ["module", "exports", "require"], { filename: file });
  execute(module, module.exports, (name) => Object.hasOwn(overrides, name) ? overrides[name] : require(name));
  return module.exports;
}
const dates = load("lib/date-code.ts");

test("export orders summary rows and company sheets by company type then company ID", async () => {
  const ExcelJS = require("exceljs");
  const exporter = load("lib/station-record-export.ts", { exceljs: { default: ExcelJS } });
  const summary = (companyId, companyType) => ({
    companyId, companyType, companyName: `会社${companyId}`,
    totalStationCount: 0, achievedStationCount: 0, totalDistance: 0, achievedDistance: 0
  });
  const sheet = (name, summaries) => ({
    key: name, name, companyIds: summaries.map(row => row.companyId), lines: [], companySummaries: summaries
  });
  const workbook = await exporter.buildStationRecordWorkbook([
    sheet("その他", [summary(20, 5), summary(10, 5)]),
    sheet("会社3", [summary(3, 2)]),
    sheet("会社8", [summary(8, 1)]),
    sheet("会社2", [summary(2, 1)])
  ]);
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ["会社別集計", "会社2", "会社8", "会社3", "その他"]);
  assert.deepEqual([2, 3, 4, 5, 6].map(row => workbook.worksheets[0].getCell(row, 1).value), ["会社2", "会社8", "会社3", "会社10", "会社20"]);
});

test("export starts with company totals, deduplicates circular stations and keeps other companies separate", async () => {
  const tables = {
    mst_company: [
      { id: 1, name: "会社別集計", company_type: 1 },
      { id: 2, name: "その他A", company_type: 5 },
      { id: 3, name: "その他B", company_type: 5 }
    ],
    mst_line: [
      { id: 1, company_id: 1, name: "環状線", display_start_station_id: 1 },
      { id: 2, company_id: 1, name: "支線", display_start_station_id: 1 }
    ],
    mst_station: [
      { id: 1, company_id: 1, name: "始発", first_achieved_on: "99999999" },
      { id: 2, company_id: 1, name: "終点", first_achieved_on: null },
      { id: 3, company_id: 2, name: "単独駅", first_achieved_on: "20200101" }
    ],
    mst_section: [
      { id: 1, line_id: 1, from_station_id: 1, to_station_id: 2, distance: 0.1, first_achieved_on: "99999999" },
      { id: 2, line_id: 1, from_station_id: 2, to_station_id: 1, distance: 0.2, first_achieved_on: null },
      { id: 3, line_id: 2, from_station_id: 1, to_station_id: 2, distance: null, first_achieved_on: "20200101" },
      { id: 4, line_id: 1, distance: 99, first_achieved_on: "20200101", is_deleted: true }
    ]
  };
  const client = createClient("https://review.invalid", "test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: class {} },
    global: { fetch: async (url) => {
      const parsed = new URL(url);
      assert.equal(parsed.searchParams.get("is_deleted"), "eq.false");
      return Response.json(tables[parsed.pathname.split("/").pop()].filter(row => !row.is_deleted));
    }}
  });
  const domain = load("lib/domain.ts", {
    "@/lib/supabase-admin": { getSupabaseAdmin: () => client }, "next/navigation": {}
  });
  const sheets = await domain.getStationRecordExportSheets();
  const ExcelJS = require("exceljs");
  const exporter = load("lib/station-record-export.ts", { exceljs: { default: ExcelJS } });
  const workbook = await exporter.buildStationRecordWorkbook(sheets);
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(await workbook.xlsx.writeBuffer());
  const summary = restored.worksheets[0];
  assert.equal(summary.name, "会社別集計");
  assert.deepEqual(summary.getRow(1).values.slice(1), [
    "会社名", "総駅数", "乗降済み駅数", "駅達成率", "総区間距離", "乗車済み距離", "区間達成率"
  ]);
  assert.deepEqual(summary.getRow(2).values.slice(1), ["会社別集計", 2, 1, 0.5, 0.3, 0.1, 0.1 / 0.3]);
  assert.deepEqual(summary.getRow(3).values.slice(1), ["その他A", 1, 1, 1, 0, 0, 0]);
  assert.deepEqual(summary.getRow(4).values.slice(1), ["その他B", 0, 0, 0, 0, 0, 0]);
  assert.equal(summary.getCell("D2").numFmt, "0.0%");
  assert.equal(summary.getCell("G2").numFmt, "0.0%");
  assert.equal(restored.worksheets[1].name, "会社別集計 (2)");
  assert.equal(restored.worksheets[1].getCell("A1").value, "環状線");
});

test("history summary counts station history once and sums all pages of current section distances", async () => {
  const stations = [
    { id: 1, revision: 0, is_deleted: true, first_achieved_on: "99999999" },
    { id: 1, revision: 1, is_deleted: false, first_achieved_on: null },
    { id: 2, revision: 0, is_deleted: false, first_achieved_on: null },
    { id: 3, revision: 0, is_deleted: true, first_achieved_on: "20200101" }
  ];
  const sections = Array.from({ length: 1001 }, (_, id) => ({
    id, is_deleted: false, distance: 0.1, first_achieved_on: "99999999"
  }));
  sections.push(
    { id: 1001, is_deleted: false, distance: 2.3, first_achieved_on: null },
    { id: 1002, is_deleted: false, distance: null, first_achieved_on: "20200101" },
    { id: 1003, is_deleted: true, distance: 99, first_achieved_on: "20200101" }
  );
  const client = createClient("https://review.invalid", "test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: class {} },
    global: { fetch: async (url) => {
      const parsed = new URL(url);
      let rows = parsed.pathname.endsWith("mst_station") ? stations : sections;
      if (parsed.searchParams.get("is_deleted") === "eq.false") {
        rows = rows.filter(row => !row.is_deleted);
      }
      const offset = Number(parsed.searchParams.get("offset") ?? 0);
      const limit = Number(parsed.searchParams.get("limit") ?? 1000);
      return Response.json(rows.slice(offset, offset + limit));
    }}
  });
  const domain = load("lib/domain.ts", {
    "@/lib/supabase-admin": { getSupabaseAdmin: () => client },
    "next/navigation": {}
  });
  const summary = await domain.getHistorySummary();
  assert.equal(summary.achievedStationCount, 1);
  assert.equal(summary.totalStationCount, 2);
  assert.equal(summary.achievedDistance, 100.1);
  assert.equal(summary.totalDistance, 102.4);
});

test("date validation accepts real, partial and unknown dates", () => {
  for (const code of [null, "99999999", "20269999", "20260299", "20240229", "20000229", "20260922"]) {
    assert.equal(dates.isValidFirstAchievedOn(code), true, String(code));
  }
  for (const code of ["20260231", "20260229", "19000229", "20260431", "20261301", "20260001", "20260100", "20269901", "abcdefgh", "", undefined, 20260101]) {
    assert.equal(dates.isValidFirstAchievedOn(code), false, String(code));
  }
});

test("changing month or leap year clears an invalid day", () => {
  assert.equal(dates.normalizeDateParts({ year: "2026", month: "02", day: "31" }).day, "");
  assert.equal(dates.normalizeDateParts({ year: "2025", month: "02", day: "29" }).day, "");
  assert.equal(dates.normalizeDateParts({ year: "2024", month: "02", day: "29" }).day, "29");
  assert.equal(dates.normalizeDateParts({ year: "2026", month: "02", day: "unknown" }).day, "unknown");
  assert.throws(() => dates.encodeFirstAchievedOn({ year: "2026", month: "02", day: "31" }));
  assert.equal(dates.encodeFirstAchievedOn({ year: "2026", month: "unknown", day: "unknown" }), "20269999");
});

function fixture(circular) {
  const rows = [
    { id: 11, line_id: 1, from_station_id: 1, to_station_id: 2, first_achieved_on: null },
    { id: 12, line_id: 1, from_station_id: 2, to_station_id: 3, first_achieved_on: null }
  ];
  if (circular) rows.push({ id: 13, line_id: 1, from_station_id: 3, to_station_id: 1, first_achieved_on: null });
  const client = createClient("https://review.invalid", "test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: class {} },
    global: {
      fetch: async (url, options) => {
        const parsed = new URL(url);
        const table = parsed.pathname.split("/").pop();
        if (options.method === "PATCH") {
          assert.match(new Headers(options.headers).get("prefer"), /count=exact/);
          assert.equal(parsed.searchParams.get("first_achieved_on"), "is.null");
          assert.equal(parsed.searchParams.get("is_deleted"), "eq.false");
          const ids = parsed.searchParams.get("id").slice(4, -1).split(",").map(Number);
          const updated = rows.filter(row => ids.includes(row.id) && row.first_achieved_on === null);
          for (const row of updated) row.first_achieved_on = JSON.parse(options.body).first_achieved_on;
          return new Response(null, { status: 204, headers: { "content-range": "*/" + updated.length } });
        }
        let data;
        if (table === "mst_line") data = { id: 1, company_id: 1, display_start_station_id: 1 };
        else if (table === "mst_company") data = { id: 1, company_type: 1, name: "Test" };
        else if (table === "mst_station") data = [1, 2, 3].map(id => ({ id, name: String(id), company_id: 1 }));
        else if (table === "mst_section") data = rows;
        else throw new Error("Unexpected query: " + table);
        return Response.json(data);
      }
    }
  });
  const domain = load("lib/domain.ts", {
    "@/lib/supabase-admin": { getSupabaseAdmin: () => client },
    "next/navigation": { notFound: () => { throw new Error("Not found"); } }
  });
  return { domain, rows };
}

test("batch recording returns exact updated counts and skips recorded sections", async () => {
  const { domain, rows } = fixture(false);
  rows[0].first_achieved_on = "20200101";
  const payload = { fromStationId: 1, toStationId: 3, firstAchievedOn: "20260922" };
  assert.equal((await domain.recordLineSectionsInRange(1, payload)).updatedCount, 1);
  assert.equal(rows[0].first_achieved_on, "20200101");
  assert.equal(rows[1].first_achieved_on, "20260922");
  assert.equal((await domain.recordLineSectionsInRange(1, payload)).updatedCount, 0);
});

test("a circular line supports returning to the first station", async () => {
  const { domain, rows } = fixture(true);
  assert.equal((await domain.recordLineSectionsInRange(1, {
    fromStationId: 2, toStationId: 1, firstAchievedOn: "20260922"
  })).updatedCount, 2);
  assert.equal(rows[0].first_achieved_on, null);
  assert.equal(rows[2].first_achieved_on, "20260922");
});

test("a circular line supports a complete lap", async () => {
  const { domain } = fixture(true);
  assert.equal((await domain.recordLineSectionsInRange(1, {
    fromStationId: 1, toStationId: 1, firstAchievedOn: "20260922"
  })).updatedCount, 3);
});

test("a straight line rejects reversed or missing stations", async () => {
  const { domain } = fixture(false);
  for (const [fromStationId, toStationId] of [[3, 1], [1, 1], [1, 999], [999, 2]]) {
    await assert.rejects(domain.recordLineSectionsInRange(1, {
      fromStationId, toStationId, firstAchievedOn: "20260922"
    }));
  }
});

test("all recording APIs reject invalid dates before updating the database", async () => {
  for (const [file, param, method] of [
    ["app/api/stations/[stationId]/route.ts", "stationId", "updateStationRecord"],
    ["app/api/sections/[sectionId]/route.ts", "sectionId", "updateSectionRecord"],
    ["app/api/lines/[lineId]/sections/route.ts", "lineId", "recordLineSectionsInRange"]
  ]) {
    let writes = 0;
    const route = load(file, {
      "@/lib/date-code": dates,
      "@/lib/domain": { [method]: async () => { writes++; return { updatedCount: 1 }; } }
    });
    for (const invalid of ["20260231", "garbage", undefined]) {
      const response = await route.PATCH(new Request("https://review.invalid", {
        method: "PATCH", body: JSON.stringify({ first_achieved_on: invalid })
      }), { params: Promise.resolve({ [param]: "1" }) });
      assert.equal(response.status, 400, file);
    }
    assert.equal(writes, 0);
    const response = await route.PATCH(new Request("https://review.invalid", {
      method: "PATCH", body: JSON.stringify({ first_achieved_on: "20240229", from_station_id: 1, to_station_id: 2 })
    }), { params: Promise.resolve({ [param]: "1" }) });
    assert.equal(response.status, 200);
    assert.equal(writes, 1);
  }
});

test("nearby search uses one RPC and returns all 100 ordered candidates", async () => {
  const expected = Array.from({ length: 100 }, (_, i) => ({
    id: i + 1001, name: String(i), company_name: "Test", distance_meters: i * 10
  }));
  let calls = 0;
  const client = createClient("https://review.invalid", "test-only", {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { transport: class {} },
    global: { fetch: async (url, options) => {
      calls++;
      assert.equal(new URL(url).pathname, "/rest/v1/rpc/nearby_stations");
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), {
        query_latitude: 35.681236, query_longitude: 139.767125
      });
      return Response.json(expected);
    }}
  });
  const domain = load("lib/domain.ts", {
    "@/lib/supabase-admin": { getSupabaseAdmin: () => client },
    "next/navigation": { notFound: () => { throw new Error("Not found"); } }
  });
  const actual = await domain.getNearbyStations(35.681236, 139.767125);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
  assert.equal(calls, 1);
});

test("nearby API rejects missing or invalid coordinates before querying", async () => {
  let calls = 0;
  const route = load("app/api/stations/nearby/route.ts", {
    "@/lib/domain": { getNearbyStations: async () => { calls++; return []; } }
  });
  const { NextRequest } = require("next/server");
  for (const query of ["", "?lat=35", "?lng=139", "?lat=&lng=139",
    "?lat=NaN&lng=139", "?lat=Infinity&lng=139", "?lat=91&lng=139",
    "?lat=35&lng=181", "?lat=-91&lng=139", "?lat=35&lng=-181"]) {
    assert.equal((await route.GET(new NextRequest("https://review.invalid/" + query))).status, 400);
  }
  assert.equal(calls, 0);
  const result = await route.GET(new NextRequest("https://review.invalid/?lat=0&lng=0"));
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { stations: [] });
  assert.equal(calls, 1);
});

test("nearby API returns a JSON error on RPC failure", async () => {
  const route = load("app/api/stations/nearby/route.ts", {
    "@/lib/domain": { getNearbyStations: async () => { throw new Error("RPC not installed"); } }
  });
  const { NextRequest } = require("next/server");
  const result = await route.GET(new NextRequest("https://review.invalid/?lat=35&lng=139"));
  assert.equal(result.status, 500);
  assert.deepEqual(await result.json(), { error: "周辺駅の取得に失敗しました。" });
});
