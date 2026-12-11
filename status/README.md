# status.knura.io

The public status page: whether tag taps, Knura Cloud and the websites are working, the last 90
days, and incidents. Design A ("Console"), approved 2026-12-11.

## How it stays up when Knura is down

| Part | Where it runs | Why |
| --- | --- | --- |
| The page (`site/`) | S3 in **us-west-2**, served by CloudFront | Knura Cloud and tap.knura.io run in us-east-1 |
| The checks | UptimeRobot, outside AWS | It sees outages AWS's own alarms might miss |
| `status.json` | Written every minute by the `knura-status-updater` function in us-west-2 | Reads UptimeRobot with a read-only key |
| `incidents.json` | Published from this folder by the **Status page** workflow | You write incident updates; no server needed |
| `status.knura.io` record | The knura.io zone in Route 53 | Route 53 is global, not tied to one region |

If UptimeRobot can't be reached, the page keeps the last status and, after 6 minutes, says it may
be out of date. You get an email if the updater keeps failing for 15 minutes.

Only the services listed in `updater/services.mjs` are published, under the names there. Other
monitors (test.knura.io, the admin console) stay private, and monitor addresses (which hold your
owner ID) are never written out.

Expected cost: under $1 a month (the function runs 43,200 times a month, inside Lambda's free tier).

## One-time setup (about 30 minutes)

Everything runs in **CloudShell in the knura-web account** (access portal → knura-web → `>_`).

1. **Make a read-only UptimeRobot key.** In UptimeRobot: **Integrations & API → API → Read-only
   API key → Create**. Copy it.

2. **Store it in us-west-2.** Set the region (top right) to **US West (Oregon) us-west-2**, open
   CloudShell, and run this. It asks for the key without showing it:

   ```sh
   read -rs KEY && aws ssm put-parameter --region us-west-2 --name /knura-status/uptimerobot-api-key \
     --type SecureString --value "$KEY" && unset KEY
   ```

3. **Make the certificate (us-east-1).** CloudFront only takes certificates from us-east-1. This
   is only needed at setup and renewal, not to serve the page.

   ```sh
   curl -sSO https://raw.githubusercontent.com/knura-dev/knura-docs/main/status/deploy/status-cert.yaml
   aws cloudformation deploy --region us-east-1 --stack-name knura-status-cert --template-file status-cert.yaml
   CERT=$(aws cloudformation describe-stacks --region us-east-1 --stack-name knura-status-cert \
     --query "Stacks[0].Outputs[?OutputKey=='CertificateArn'].OutputValue" --output text); echo $CERT
   ```

4. **Make the page and updater (us-west-2).** Put your email where it says so:

   ```sh
   curl -sSO https://raw.githubusercontent.com/knura-dev/knura-docs/main/status/deploy/status-site.yaml
   aws cloudformation deploy --region us-west-2 --stack-name knura-status \
     --template-file status-site.yaml --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides CertificateArn=$CERT AlarmEmail=you@knura.io
   aws cloudformation describe-stacks --region us-west-2 --stack-name knura-status \
     --query "Stacks[0].Outputs[].[OutputKey,OutputValue]" --output table
   ```

   It takes 5 to 15 minutes, mostly CloudFront. Then confirm the email AWS sends you.

5. **Give the outputs to GitHub.** **knura-dev/knura-docs → Settings → Secrets and variables →
   Actions → Variables**, three new repository variables:

   | Name | Value (from step 4) |
   | --- | --- |
   | `STATUS_ROLE_ARN` | `RoleArn` |
   | `STATUS_BUCKET` | `BucketName` |
   | `STATUS_DISTRIBUTION_ID` | `DistributionId` |

6. **Publish.** **Actions → Status page → Run workflow** on `main`. When it's green, wait a
   minute and open https://status.knura.io.

## Posting an incident

Edit `site/incidents.json` on github.com (the pencil icon), commit to `main`, and it's live
about a minute later. Newest incident first, newest update first:

```json
{
  "incidents": [
    {
      "title": "Hosted taps failing for some accounts",
      "impact": "minor",
      "resolved": false,
      "updates": [
        { "at": "2027-02-10T20:14:00-06:00", "status": "Investigating", "text": "Some taps show an error page. If a tap fails, tap again. Nothing is lost." }
      ]
    }
  ]
}
```

- `impact`: `minor` (amber), `major` (red) or `maintenance` (not counted as an incident).
- While `resolved` is `false`, the incident shows at the top and its title becomes the headline.
- To update it, add a new entry at the **top** of `updates`. To close it, add a `Resolved` update
  and set `resolved` to `true`. It then moves to Past incidents for 90 days.
- `at` is the time with its offset: `-06:00` is US Central standard time.

## Changing what's shown

`updater/services.mjs` lists each service, its group, and the UptimeRobot monitor that answers
for it, by the monitor's exact name. Renaming a monitor in UptimeRobot means changing it here too.
`Stockroom` appears by itself once a monitor named `Knura Cloud - Stockroom` exists.

Tests: `node --test status/updater/status.test.mjs`.
