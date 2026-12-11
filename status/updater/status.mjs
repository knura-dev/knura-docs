// Turns UptimeRobot's monitors into the status.json that status.knura.io reads. No AWS or network
// calls here, so it can be tested on its own (status.test.mjs).

export const DAYS = 90;
const DAY = 86400;
/** Down for less than this in a day shows as "partly down" (amber); this long or more is red. */
export const SHORT_OUTAGE = 15 * 60;

/** UptimeRobot (API v2) monitor status: 0 paused, 1 not checked yet, 2 up, 8 seems down, 9 down. */
export function stateOf(status) {
    switch (status) {
        case 2: return "up";
        case 8: return "degraded";
        case 9: return "down";
        default: return "unknown";
    }
}

/**
 * One entry a day for the last DAYS days, oldest first, the last one today (UTC days):
 * "n" not watched yet, "" no problems, "w" down for under SHORT_OUTAGE, "x" down longer.
 *
 * @param logs the monitor's logs: type 1 = went down, with `datetime` and `duration` in seconds
 *     (for an outage still going on, the duration so far)
 * @param created when the monitor was made, in seconds
 * @param now the time now, in seconds
 */
export function days(logs, created, now) {
    const today = Math.floor(now / DAY);
    const first = today - (DAYS - 1);
    const down = new Array(DAYS).fill(0);
    for (const log of logs ?? []) {
        if (log?.type !== 1) continue;
        const start = Number(log.datetime);
        const end = start + Math.max(0, Number(log.duration) || 0);
        if (!Number.isFinite(start)) continue;
        for (let d = Math.max(first, Math.floor(start / DAY)); d <= Math.min(today, Math.floor(end / DAY)); d++) {
            const overlap = Math.min(end, (d + 1) * DAY) - Math.max(start, d * DAY);
            if (overlap > 0) down[d - first] += overlap;
        }
    }
    const createdDay = Number.isFinite(Number(created)) && Number(created) > 0 ? Math.floor(Number(created) / DAY) : first;
    return down.map((secs, i) => (first + i < createdDay ? "n" : secs === 0 ? "" : secs < SHORT_OUTAGE ? "w" : "x"));
}

/** The uptime percentage UptimeRobot gave for the custom range, as text with two decimals. */
function uptime(monitor) {
    const value = Number.parseFloat(String(monitor?.custom_uptime_ratio ?? "").split("-")[0]);
    return Number.isFinite(value) ? value.toFixed(2) : null;
}

/**
 * The whole status.json. Only the services in `services` appear, under their own names, so private
 * monitors and every monitor's address stay out of it.
 */
export function build(services, monitors, now) {
    const byName = new Map();
    for (const m of monitors ?? []) {
        if (m && typeof m.friendly_name === "string") byName.set(m.friendly_name, m);
    }
    const groups = [];
    for (const group of services) {
        const items = [];
        for (const s of group.items) {
            const m = byName.get(s.monitor);
            if (!m && s.optional) continue;
            items.push({
                id: s.id,
                name: s.name,
                about: s.about,
                state: m ? stateOf(m.status) : "unknown",
                uptime: m ? uptime(m) : null,
                days: m ? days(m.logs, m.create_datetime, now) : new Array(DAYS).fill("n"),
            });
        }
        if (items.length) groups.push({ name: group.group, items });
    }
    return { updated: new Date(now * 1000).toISOString(), groups };
}
