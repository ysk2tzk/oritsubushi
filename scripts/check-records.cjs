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
  vm.runInNewContext(outputText, {
    module, exports: module.exports,
    require: (name) => Object.hasOwn(overrides, name) ? overrides[name] : require(name),
    Date, Map, Set
  }, { filename: file });
  return module.exports;
}
const dates = load("lib/date-code.ts");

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
