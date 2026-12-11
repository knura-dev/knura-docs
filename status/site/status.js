// status.knura.io: reads status.json (written every minute by the updater in us-west-2) and
// incidents.json (published from this repository), and draws the page. Refreshes every minute.
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TZ = "America/Chicago";
const STALE_MS = 6 * 60 * 1000;
const DAY_MS = 86400 * 1000;
const STATE = { up: ["ok", "Working"], degraded: ["warn", "Degraded"], down: ["bad", "Down"], unknown: ["unknown", "No data"] };
const RANK = { up: 0, unknown: 1, degraded: 2, down: 3 };
const DAYWORD = { "": "no problems", w: "down for a few minutes", x: "down for part of the day", n: "not watched yet" };

const time = (iso, opts) => new Intl.DateTimeFormat(undefined, { timeZone: TZ, ...opts }).format(new Date(iso));
const clock = iso => time(iso, { hour: "numeric", minute: "2-digit" });
const shortDate = iso => time(iso, { month: "short", day: "numeric" });
function ago(iso) {
    const mins = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    return mins < 1 ? "just now" : mins === 1 ? "1 min ago" : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
}
function lasted(inc) {
    if (inc.duration) return inc.duration;
    const t = inc.updates.map(u => +new Date(u.at)).filter(Number.isFinite);
    if (t.length < 2) return "";
    const mins = Math.round((Math.max(...t) - Math.min(...t)) / 60000);
    return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

async function load(path) {
    const r = await fetch(path, { cache: "no-cache" });
    if (!r.ok) throw new Error(path + " " + r.status);
    return r.json();
}

function render(status, incidents) {
    const items = status ? status.groups.flatMap(g => g.items) : [];
    const open = incidents.filter(i => !i.resolved);
    const stale = !status || Date.now() - new Date(status.updated) > STALE_MS;

    // Overall state: the worst service, raised by any open incident.
    let worst = items.reduce((w, s) => (RANK[s.state] > RANK[w] ? s.state : w), "up");
    if (!items.length) worst = "unknown";
    for (const i of open) {
        if (i.impact === "major") worst = "down";
        else if (i.impact === "minor" && RANK[worst] < RANK.degraded) worst = "degraded";
    }
    const head = {
        up: ["All systems working", "Taps, Knura Cloud and the websites are working normally."],
        degraded: ["Some services are having problems", "Some things may fail or be slow. Self-hosted Knura isn't affected."],
        down: ["Some services are down", "Not everything is answering. Your tags, keys and data are safe."],
        unknown: ["Status unknown", "We can't show the latest status right now."],
    }[worst];
    $("sum").innerHTML = `<span class="dot c-${STATE[worst][0]}"></span><div><h1>${esc(open[0]?.title || head[0])}</h1><p>${esc(head[1])}</p></div>`
        + (status ? `<span class="when">Updated ${esc(ago(status.updated))}</span>` : "");

    const ups = items.map(s => parseFloat(s.uptime)).filter(Number.isFinite);
    const since = Date.now() - 90 * DAY_MS;
    const recent = incidents.filter(i => i.impact !== "maintenance" && i.updates.some(u => +new Date(u.at) >= since));
    $("figs").innerHTML = [
        [ups.length ? (ups.reduce((a, b) => a + b, 0) / ups.length).toFixed(2) + "%" : "–", "Uptime, all services, 90 days"],
        [String(recent.length), "Incidents in 90 days"],
        [status ? ago(status.updated) : "–", "Last checked"],
    ].map(([b, s]) => `<div class="fg"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join("");

    $("notice").innerHTML = open.map(i => {
        const u = i.updates[0];
        return `<div class="notice ${i.impact === "major" ? "bad" : ""}"><div class="k">${esc(u.status)} · ${esc(clock(u.at))}</div><h3>${esc(i.title)}</h3><p>${esc(u.text)}</p><small>We'll post updates here as it changes.</small></div>`;
    }).join("") + (stale ? `<div class="notice info"><div class="k">Status may be out of date</div><p>We can't reach our outside monitor right now, so this page may not show the latest. If something isn't working for you, email support@knura.io.</p></div>` : "");

    if (status) {
        const groups = status.groups;
        $("svcs").innerHTML = groups.map((g, gi) => {
            const gw = g.items.reduce((w, s) => (RANK[s.state] > RANK[w] ? s.state : w), "up");
            const wide = gi === groups.length - 1 && groups.length % 2 === 1;
            return `<section class="panel${wide ? " wide" : ""}"><div class="grpname">${esc(g.name)}<span class="c-${STATE[gw][0]}">${gw === "up" ? "All working" : STATE[gw][1]}</span></div><div class="items">`
                + g.items.map(s => {
                    const [cls, word] = STATE[s.state] ?? STATE.unknown;
                    return `<div class="svc"><div class="sn">${esc(s.name)}<small>${esc(s.about)}</small></div><span class="pill c-${cls}"><i></i>${word}</span>
                    <div class="strip" data-id="${esc(s.id)}">${s.days.map((d, i) => `<i class="${esc(d)}${i === s.days.length - 1 ? " now" : ""}" data-i="${i}"></i>`).join("")}</div>
                    <div class="cap"><span>90 days ago</span><span>${s.uptime ? esc(s.uptime) + "% up" : "Not enough data yet"}</span><span>Today</span></div><div class="tip" id="tip-${esc(s.id)}"></div></div>`;
                }).join("") + "</div></section>";
        }).join("");
    }

    const past = incidents.filter(i => i.resolved && i.updates.some(u => +new Date(u.at) >= since));
    $("incs").innerHTML = past.length ? past.map((x, n) => {
        const first = x.updates[x.updates.length - 1];
        return `<details class="inc"${n === 0 ? " open" : ""}><summary><span class="dt">${esc(shortDate(first.at))}</span><span class="tt">${esc(x.title)}</span><span class="ln">${esc(x.impact === "maintenance" ? "Maintenance" : lasted(x))}</span></summary><ol>${x.updates.map(u => `<li><b>${esc(u.status)}</b> ${esc(u.text)}<span>${esc(shortDate(u.at))}, ${esc(clock(u.at))}</span></li>`).join("")}</ol></details>`;
    }).join("") : `<p class="empty">No incidents in the last 90 days.</p>`;
}

function valid(list) {
    return (Array.isArray(list) ? list : []).filter(i => i && typeof i.title === "string" && Array.isArray(i.updates) && i.updates.length);
}

async function refresh() {
    const [status, inc] = await Promise.all([load("/status.json").catch(() => null), load("/incidents.json").catch(() => ({ incidents: [] }))]);
    render(status && Array.isArray(status.groups) ? status : null, valid(inc.incidents));
}

$("svcs").addEventListener("mouseover", e => {
    const cell = e.target.closest(".strip i");
    if (!cell) return;
    const strip = cell.parentElement, n = strip.children.length, i = +cell.dataset.i;
    const day = new Date(Date.now() - (n - 1 - i) * DAY_MS);
    const kind = ["w", "x", "n"].find(k => cell.classList.contains(k)) ?? "";
    const tip = $("tip-" + strip.dataset.id);
    if (tip) tip.textContent = `${day.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}: ${DAYWORD[kind]}`;
});

refresh();
setInterval(refresh, 60000);
}
