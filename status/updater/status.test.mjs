// Run with: node --test status/updater/status.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { DAYS, SHORT_OUTAGE, build, days, stateOf } from "./status.mjs";

const DAY = 86400;
const NOW = 20000 * DAY + 12 * 3600; // noon UTC on some day
const TODAY = 20000 * DAY;

test("monitor status codes map to page states", () => {
    assert.equal(stateOf(2), "up");
    assert.equal(stateOf(8), "degraded");
    assert.equal(stateOf(9), "down");
    assert.equal(stateOf(0), "unknown");
    assert.equal(stateOf(1), "unknown");
});

test("days: short outages are amber, long ones red, before the monitor existed is not watched", () => {
    const logs = [
        { type: 1, datetime: TODAY + 3600, duration: 300 }, // 5 minutes today
        { type: 2, datetime: TODAY + 3900, duration: 0 }, // back up: ignored
        { type: 1, datetime: TODAY - 3 * DAY + 100, duration: 2 * 3600 }, // 2 hours, 3 days ago
        { type: 99, datetime: TODAY - 5 * DAY, duration: 9999 }, // paused: ignored
    ];
    const d = days(logs, TODAY - 10 * DAY, NOW);
    assert.equal(d.length, DAYS);
    assert.equal(d[DAYS - 1], "w");
    assert.equal(d[DAYS - 4], "x");
    assert.equal(d[DAYS - 6], "");
    assert.equal(d[DAYS - 11], "");
    assert.equal(d[DAYS - 12], "n");
    assert.equal(d[0], "n");
});

test("days: an outage over midnight counts on both days", () => {
    const d = days([{ type: 1, datetime: TODAY - 600, duration: 1200 }], 1, NOW);
    assert.equal(d[DAYS - 2], "w"); // 10 minutes yesterday
    assert.equal(d[DAYS - 1], "w"); // 10 minutes today
    const long = days([{ type: 1, datetime: TODAY - SHORT_OUTAGE, duration: 2 * SHORT_OUTAGE }], 1, NOW);
    assert.equal(long[DAYS - 2], "x");
    assert.equal(long[DAYS - 1], "x");
});

test("build: only listed services appear, by their page names, never with addresses", () => {
    const services = [
        { group: "Taps", items: [
            { id: "tap", name: "Tag taps", about: "a", monitor: "Resolve - TrueTaps" },
            { id: "gone", name: "Missing", about: "b", monitor: "Not in UptimeRobot" },
        ] },
        { group: "Extra", items: [{ id: "opt", name: "Optional", about: "c", monitor: "Nope", optional: true }] },
    ];
    const monitors = [
        { friendly_name: "Resolve - TrueTaps", url: "https://tap.knura.io/api/v1/owners/secret123", status: 2,
          custom_uptime_ratio: "99.9871", create_datetime: TODAY - 2 * DAY, logs: [] },
        { friendly_name: "test.knura.io", url: "https://test.knura.io/app", status: 9, logs: [] },
    ];
    const s = build(services, monitors, NOW);
    assert.equal(s.groups.length, 1, "a group with only missing optional services is left out");
    assert.equal(s.groups[0].name, "Taps");
    const [tap, gone] = s.groups[0].items;
    assert.equal(tap.name, "Tag taps");
    assert.equal(tap.state, "up");
    assert.equal(tap.uptime, "99.99");
    assert.equal(gone.state, "unknown");
    assert.ok(gone.days.every(x => x === "n"));
    const text = JSON.stringify(s);
    assert.ok(!text.includes("secret123"), "monitor addresses never leave the function");
    assert.ok(!text.includes("test.knura.io"), "private monitors never appear");
    assert.equal(s.updated, new Date(NOW * 1000).toISOString());
});
