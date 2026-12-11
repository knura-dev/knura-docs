// What status.knura.io shows, and which UptimeRobot monitor answers for each service.
//
// Monitors are matched by their name in UptimeRobot, exactly as typed there. Only monitors listed
// here are ever published: anything else in the account (test.knura.io, the admin console, test
// monitors) stays private, and monitor addresses are never written out at all.
//
// A service marked `optional` is left off the page until a monitor with that name exists.
export const SERVICES = [
    {
        group: "Taps",
        items: [
            { id: "tap", name: "Tag taps", about: "tap.knura.io, where every Knura tag link starts", monitor: "Resolve - TrueTaps" },
            { id: "check", name: "Hosted tap checking", about: "Checks taps for Knura Cloud accounts", monitor: "Knura Cloud - TrueTaps" },
        ],
    },
    {
        group: "Knura Cloud",
        items: [
            { id: "dash", name: "Dashboard and sign-in", about: "app.knura.io", monitor: "Knura Cloud - Dashboard and Sign-ins" },
            { id: "stockroom", name: "Stockroom", about: "The Stockroom console", monitor: "Knura Cloud - Stockroom", optional: true },
        ],
    },
    {
        group: "Websites",
        items: [
            { id: "site", name: "knura.io", about: "Website and downloads", monitor: "knura.io" },
            { id: "docs", name: "docs.knura.io", about: "Documentation", monitor: "docs.knura.io" },
        ],
    },
];
