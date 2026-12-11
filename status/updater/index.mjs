// The Lambda function behind status.knura.io. Every minute it asks UptimeRobot how each monitor is
// doing and writes status.json into the page's bucket. It runs in us-west-2 on purpose: the rest of
// Knura runs in us-east-1, and the status page has to keep working when that region doesn't.
//
// If UptimeRobot can't be reached, it writes nothing: the page keeps the last status.json and says
// the status is out of date once it's more than a few minutes old.
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { SSMClient, GetParameterCommand } from "@aws-sdk/client-ssm";
import { SERVICES } from "./services.mjs";
import { DAYS, build } from "./status.mjs";

const s3 = new S3Client({});
const ssm = new SSMClient({});
let apiKey;

async function key() {
    if (!apiKey) {
        const r = await ssm.send(new GetParameterCommand({ Name: process.env.API_KEY_PARAMETER, WithDecryption: true }));
        apiKey = r.Parameter.Value.trim();
    }
    return apiKey;
}

async function monitors() {
    const now = Math.floor(Date.now() / 1000);
    const body = new URLSearchParams({
        api_key: await key(),
        format: "json",
        logs: "1",
        logs_start_date: String(now - DAYS * 86400),
        logs_end_date: String(now),
        custom_uptime_ratios: String(DAYS),
    });
    // UptimeRobot's v2 API ("legacy"): still served, with a read-only key. Only this function talks to it.
    const r = await fetch("https://api.uptimerobot.com/v2/getMonitors", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "cache-control": "no-cache" },
        body,
        signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`UptimeRobot answered HTTP ${r.status}`);
    const json = await r.json();
    if (json.stat !== "ok") throw new Error(`UptimeRobot refused: ${json.error?.type ?? "unknown"}`);
    return json.monitors ?? [];
}

export async function handler() {
    const status = build(SERVICES, await monitors(), Math.floor(Date.now() / 1000));
    await s3.send(new PutObjectCommand({
        Bucket: process.env.BUCKET,
        Key: "status.json",
        Body: JSON.stringify(status),
        ContentType: "application/json",
        // CloudFront and browsers keep it for 30 seconds at most.
        CacheControl: "public, max-age=30",
    }));
    console.log(JSON.stringify({ msg: "status written", services: status.groups.reduce((n, g) => n + g.items.length, 0) }));
}
