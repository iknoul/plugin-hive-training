# Runbook: ShipHub on ECS Fargate (Day 41)

How to bring ShipHub up in AWS, check it, break it on purpose and tear it all
down, with the times measured on the day. Step-by-step console help is in
[`deploy/DAY-41-GUIDE.md`](../../deploy/DAY-41-GUIDE.md); this is the record.

- **Region:** `ap-southeast-2`. **Account:** masked as `<account>` everywhere.
- **Commit deployed:** `4a8ad34a25ee` (images and task definitions; the task definitions also carry the `awslogs-create-group` fix, problem 2)
- **Date:** 2026-12-21 to 2026-12-23 (UTC). **Operator:** Shamil Rahman
- The **Actual** column comes from `timings.log` (one line per script run, failed runs included). Times are UTC.

## Before you start

| Check | How |
|---|---|
| AWS Budget with an email alert exists | Billing → Budgets (`01-budget.png`); `deploy.sh preflight` warns if none |
| Logged in with a role, not long-lived keys | `aws sts get-caller-identity` |
| Tests, lint and CI green on this commit | `npm test` in each service, `npm run deploy:check`, GitHub Actions |
| Docker Compose still works (no TLS on the laptop) | `npm run dev`, then `curl localhost:3000/health/ready` |
| MongoDB Atlas M0 in Sydney, URI at hand | Atlas → Connect → Drivers |

## Command order

Run from the repo root. Each script stops at the first failure and prints the AWS message.

| # | Command | What it does | Expected | Actual |
|---|---|---|---|---|
| 1 | `aws ssm put-parameter ...` (guide step 12) | 11 SecureStrings: DB, Mongo, JWT, keys, webhook secrets, demo logins | 2 min | by hand before the stack; the Mongo URI had to be re-entered (problem 3) |
| 2 | `aws cloudformation deploy --stack-name shiphub --template-file infra/shiphub.yml ...` | VPC, security group chain, ALB, RDS, ECR, log groups, roles, cluster, Cloud Map, String parameters. **Billing per hour starts.** | 12–15 min | **7 min 48 s** (15:44:47 → 15:52:35 on 12-21), after a first try failed on a name conflict (problem 1) |
| 3 | `deploy/scripts/deploy.sh preflight` | login, Budget, clean tree, stack ready, all 16 SSM names exist | < 1 min | 12 s (failed twice first: uncommitted files) |
| 4 | `deploy/scripts/deploy.sh build` | 4 images, `linux/amd64`, tag = commit SHA, pushed once | 5–10 min | 180 s |
| 5 | `deploy/scripts/deploy.sh register` | `deploy:check` offline, then 10 task definitions | 1 min | 24 s (failed twice first: problem 2) |
| 6 | `deploy/scripts/deploy.sh migrate` | api, tracking, carrier migrations one at a time; **stops unless each exits 0** | 3–5 min | 183 s (failed once first: problem 3) |
| 7 | `deploy/scripts/deploy.sh services` | 6 services, circuit breaker + rollback, wait until stable and `COMPLETED` | 5–10 min | 49 s for the last run; the first run failed (problem 4) |
| 8 | `deploy/scripts/deploy.sh seed` | demo sellers, items and an admin for the journey (passwords from SSM) | 1–2 min | 126 s |
| 9 | `deploy/scripts/verify.sh all` | services, targets, readiness, internal paths | 2–3 min | services 19 s, targets 7 s, ready 80 s, internal 42 s (re-run after step 8, problem 6) |
| 10 | `deploy/scripts/verify.sh journey` then `verify.sh logs` | order → label → carrier event; one Logs Insights query | 2–6 min | journey 28 s (failed twice first: problem 5), logs 9 s |
| 11 | `deploy/scripts/verify.sh metrics` | AWS metric baseline per service | 1 min | 41 s |
| 12 | `deploy/scripts/deploy.sh break-ssm`, then `fix-ssm` | deliberate failure and its fix | 10–15 min | break 662 s, fix 27 s |
| 13 | `deploy/scripts/teardown.sh` | services → tasks → task definitions → stack → SSM | 10–15 min | 246 s (stack delete 1 min 42 s; first attempt aborted, problem 7) |
| 14 | `deploy/scripts/verify.sh nothing-left` | proves nothing billed per hour remains | < 1 min | 20 s, every line PASS |
| | **Total** (stack created → stack deleted) | | **≈ 1.5–2 h** | **34 h 24 min** (stack lived 12-21 15:44 → 12-23 02:08 across three sessions; about 1.5 h of script time) |

## Verification results

| Requirement | Evidence | Result |
|---|---|---|
| Every service at its desired count, rollout `COMPLETED` | `05-services.txt`, `05-services.png` | **Pass**: 6/6 at 1/1, rollout `COMPLETED` on revision 1 |
| ALB targets healthy (`/health/ready`) | `06-targets.txt`, `06-targets.png` | **Pass**: 1 target, `healthy` |
| Readiness: every database connected, PostgreSQL over TLS | `07-ready.txt` (`tls: TLSv1.x` per service) | **Pass**: postgres, mongo, sqs `up`; tracking-api and carrier answer inside the VPC; every service `TLSv1.3`. The api says `degraded` only because Redis (optional, not deployed) is down |
| `/internal*` and `/metrics*` are 404 through the ALB; task IPs do not answer | `08-internal-blocked.txt` | **Pass**: 10/10 requests 404; the 3 task IPs time out |
| One journey: order → label → carrier event, through every service and the workers | `09-journey.txt` | **Pass**: ORD-005003 → MOCK_EXPRESS label `BOOKED` → tracking history (2 events) → carrier status update processed by the api-worker |
| One correlation ID in every service's logs, one Logs Insights query, followed to the worker | `10-logs-insights.txt`, `10-logs-insights.png` | **Partial**: 25 lines in api, api-worker, tracking-api, tracking-worker; 0 in carrier and carrier-worker (gap B) |
| AWS metric baseline per service | `11-metrics-baseline.md` | **Pass**: CPU 0.7–9.6 %, memory 4–13 %, ALB 68 ms, no 5XX, queues empty |
| Production refuses an unencrypted database connection | `postgres-tls.test.js` in all three services (CI) | **Pass** (CI); RDS also has `rds.force_ssl=1` |

Logs Insights query (log groups `/shiphub/api`, `/shiphub/api-worker`,
`/shiphub/tracking-api`, `/shiphub/tracking-worker`, `/shiphub/carrier`,
`/shiphub/carrier-worker`):

```
fields @timestamp, @log, service, event, message, @message
| filter correlationId = "<id from correlation-id.txt>" or @message like "<id>"
| sort @timestamp asc
| limit 500
```

## Deliberate failure

| | |
|---|---|
| What was broken | api task definition reads `/shiphub/prod/api/jwt-secret-TYPO`, a parameter that does not exist |
| Exact AWS message | `ResourceInitializationError: unable to pull secrets or registry auth: execution resource retrieval failed: unable to retrieve secrets from ssm: service call has been retried 1 time(s): invalid ssm parameters: /shiphub/prod/api/jwt-secret-TYPO` (stop code `TaskFailedToStart`) |
| Where it was found | ECS → Clusters → shiphub → Services → api → Tasks → Stopped → Stopped reason; also the service's Events tab |
| Why | the execution role asks SSM for that name when the task starts; SSM answers ParameterNotFound, so the container is never created |
| What ECS did | circuit breaker marked the deployment `FAILED` after `4` failed tasks and rolled back to `shiphub-api:1`; the old task kept serving (minimum healthy 100 %) |
| Fix | `deploy.sh fix-ssm`: the good revision back, the broken one deregistered |
| Time to detect / to recover | `≈ 1` min / `≈ 11` min (662 s, by the circuit breaker on its own); details in `12-break.md` |

## Cost

Billed per hour while the stack exists (estimate from ADR 003, `ap-southeast-2`;
check the Pricing Calculator for current prices):

| Item | Quantity | ≈ per hour |
|---|---|---|
| Fargate: api (0.5 vCPU, 1 GB) | 1 task | $0.030 |
| Fargate: workers, tracking-api, carrier (0.25 vCPU, 0.5 GB) | 5 tasks | $0.074 |
| Public IPv4 addresses | 6 tasks + 2 ALB | $0.040 |
| Application Load Balancer (+ minimal LCU) | 1 | $0.025–0.035 |
| RDS PostgreSQL `db.t4g.micro`, Single-AZ, 20 GB gp3 | 1 | $0.030 |
| **Total** | | **≈ $0.20 / hour** |

Not billed per hour: ECR storage, CloudWatch Logs (per GB), SSM standard
parameters (free), the Route 53 zone behind Cloud Map ($0.50 / month, not
charged if deleted within 12 hours), Atlas M0 (free).

| Measured | Value |
|---|---|
| Stack created → deleted (CloudFormation events) | `34 h 24 min` (2026-12-21 15:44 → 2026-12-23 02:08 UTC) |
| Cost Explorer, grouped by service, charge type **Usage** (credits excluded) | **$3.86** for 12-21 and 12-22: ECS $1.26, RDS $0.75, ELB $0.71, VPC (public IPv4) $0.64, Route 53 $0.50 (`14-cost.png`). 12-23 (the last 2 h 08 min) not yet in Cost Explorer: ≈ $0.20 more, ≈ $4.05 in all |
| Measured cost per hour | **≈ $0.10 / hour** ($3.36 for 32.3 h, without Route 53's flat $0.50 per hosted zone); ≈ $0.12 / hour with it. About half the $0.20 estimate: Fargate and RDS cost less than assumed. The zone lived over 12 h, so its $0.50 was charged |

Account credits covered all of it, so the amount paid was $0. Cost Explorer shows **net** cost by default, which is $0.00 here; filter **Charge type → exclude Credit** to see the usage. The daily budget of US$1.00 alerted twice (US$3.31 on 12-22).

## Teardown proof

`13-teardown.txt`: every line must be `PASS`. Stack gone; no ECS
cluster or task, load balancer, RDS instance, NAT gateway, Elastic IP, public
IPv4 interface, ECR repository, Cloud Map namespace or `/shiphub/prod`
parameter in `ap-southeast-2`. The SQS queues and S3 bucket from before Day 41
are kept on purpose (not billed per hour).

## When something fails

| Symptom | Where to look | Usual cause |
|---|---|---|
| Stack `ROLLBACK_COMPLETE` | CloudFormation → shiphub → Events → first `CREATE_FAILED` | a parameter missing in SSM, a name already in use; delete the stack, fix, retry |
| Migration exits non-zero | `04-migrate.txt`, CloudWatch `/shiphub/*-migrate` | database or Mongo URI wrong, Atlas network access |
| Task stops before the container starts | ECS → Tasks → Stopped → Stopped reason | `ResourceInitializationError`: SSM name wrong, or the image tag not in ECR |
| Task starts then exits at once | CloudWatch `/shiphub/<service>`, last line | `Invalid configuration:` lists every bad setting (fail fast) |
| Target unhealthy | EC2 → Target Groups → shiphub-api → Targets | `/health/ready` 503: a dependency down; see the response body |
| `PGSSLMODE: production refuses ...` | `/shiphub/<service>` | the task definition lost `PGSSLMODE=verify-full` (`deploy:check` should have caught it) |
| `unable to verify the first certificate` | `/shiphub/<service>` | `PGSSLROOTCERT` is not the RDS bundle in the image |

## Problems hit on the day

| # | Symptom | Cause | Fix |
|---|---|---|---|
| 1 | `cloudformation deploy`: `Failed to create the changeset ... [AWS::EarlyValidation::ResourceExistenceCheck]` | An empty ECS cluster `shiphub`, made by hand earlier, already existed, and the stack names its cluster `shiphub`. The real reason is only in `aws cloudformation describe-events --change-set-name <id>` (`NAME_CONFLICT_VALIDATION`) | Deleted the empty cluster, deployed again |
| 2 | `register`: `Log driver awslogs option 'awslogs-create-group' should only be set to 'true', else omit option` | All 10 task definitions set `"awslogs-create-group": "false"`; ECS accepts only `"true"` | Removed the option (off is the default). `deploy:check` checks structure only, so AWS was the first to reject it |
| 3 | `api-migrate` exit 1: `MONGODB_URI: invalid MongoDB connection URI`, then `querySrv ENOTFOUND _mongodb._tcp.shiphub.xxxx.mongodb.net` | `read -rs` in step 12 captured the pasted `put` lines that followed (13 lines in one parameter); the only URI in them was a placeholder | Stored the real Atlas URI on its own. Paste only the URI at that prompt |
| 4 | `api-worker`, `tracking-api`, `tracking-worker`: circuit breaker `tasks failed to start` | `services` was run before `migrate` had succeeded: `database "shiphub_tracking" does not exist` and the bad Mongo URI. Re-running `services` did not help: same revision, so no new deployment | `update-service --force-new-deployment` on the 3 after migrate. Order matters: migrate, then services |
| 5 | `journey`: `order ORD-005001 is not in the seller's items`, then `Cannot return null for non-nullable field SellerItem.status` | `sellerItems` reads the `order_status_view` read model, projected asynchronously (≈ 4 s lag), and the projector writes the item and its status in two steps | `journey.mjs` polls for up to 30 s and retries that error (gap A) |
| 6 | Phase 4 checks printed `None` or nothing, yet ended `ok` | Run before the services existed; `verify.sh` does not fail on an empty result | Re-ran after step 8. `verify.sh` should fail on empty results |
| 7 | `teardown.sh`: `nothing deleted` | Pasted together with the next command, which became the answer to "Type delete" | Run `teardown.sh` alone and type `delete` |

## Known gaps (after Day 41)

- **A. Null status window in the read model.** `orderStatusViewProjector.js`
  pushes the item, then sets its status in a second write; a `sellerItems` query
  in between fails on the non-null `SellerItem.status`. Fix: put the initial
  status in the same `$push`.
- **B. The carrier does not log correlation IDs.** The api sends
  `x-correlation-id`, but `shiphub-carrier` neither reads nor logs it (plain-text
  logs, no request log). Its part of the journey shows only through the api's
  `carrier.request` and the api-worker's webhook events.
- **C. No application metrics in AWS.** `/metrics` is blocked at the ALB and
  nothing scrapes it (decision D5 open); the baseline uses AWS's own metrics.
- **D. `deploy.yml` cannot run yet.** No GitHub OIDC provider or deploy role,
  and no repository variables (`DEPLOY_ENABLED` is off).
