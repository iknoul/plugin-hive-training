# Runbook: ShipHub on ECS Fargate (Day 41)

How to bring ShipHub up in AWS, check it, break it on purpose and tear it all
down, with the times measured on the day. Step-by-step console help is in
[`deploy/DAY-41-GUIDE.md`](../../deploy/DAY-41-GUIDE.md); this is the record.

- **Region:** `ap-southeast-2`. **Account:** masked as `<account>` everywhere.
- **Commit deployed:** `__________` (`git rev-parse --short=12 HEAD`)
- **Date:** `__________`. **Operator:** `__________`
- Fill the **Actual** column from `timings.log`; the scripts write a line per step.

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
| 1 | `aws ssm put-parameter ...` (guide step 12) | 11 SecureStrings: DB, Mongo, JWT, keys, webhook secrets, demo logins | 2 min | |
| 2 | `aws cloudformation deploy --stack-name shiphub --template-file infra/shiphub.yml ...` | VPC, security group chain, ALB, RDS, ECR, log groups, roles, cluster, Cloud Map, String parameters. **Billing per hour starts.** | 12–15 min | |
| 3 | `deploy/scripts/deploy.sh preflight` | login, Budget, clean tree, stack ready, all 16 SSM names exist | < 1 min | |
| 4 | `deploy/scripts/deploy.sh build` | 4 images, `linux/amd64`, tag = commit SHA, pushed once | 5–10 min | |
| 5 | `deploy/scripts/deploy.sh register` | `deploy:check` offline, then 10 task definitions | 1 min | |
| 6 | `deploy/scripts/deploy.sh migrate` | api, tracking, carrier migrations one at a time; **stops unless each exits 0** | 3–5 min | |
| 7 | `deploy/scripts/deploy.sh services` | 6 services, circuit breaker + rollback, wait until stable and `COMPLETED` | 5–10 min | |
| 8 | `deploy/scripts/deploy.sh seed` | demo sellers, items and an admin for the journey (passwords from SSM) | 1–2 min | |
| 9 | `deploy/scripts/verify.sh all` | services, targets, readiness, internal paths | 2–3 min | |
| 10 | `deploy/scripts/verify.sh journey` then `verify.sh logs` | order → label → carrier event; one Logs Insights query | 2–6 min | |
| 11 | `deploy/scripts/verify.sh metrics` | AWS metric baseline per service | 1 min | |
| 12 | `deploy/scripts/deploy.sh break-ssm`, then `fix-ssm` | deliberate failure and its fix | 10–15 min | |
| 13 | `deploy/scripts/teardown.sh` | services → tasks → task definitions → stack → SSM | 10–15 min | |
| 14 | `deploy/scripts/verify.sh nothing-left` | proves nothing billed per hour remains | < 1 min | |
| | **Total** (stack created → stack deleted) | | **≈ 1.5–2 h** | |

## Verification results

| Requirement | Evidence | Result |
|---|---|---|
| Every service at its desired count, rollout `COMPLETED` | `05-services.txt`, `05-services.png` | |
| ALB targets healthy (`/health/ready`) | `06-targets.txt`, `06-targets.png` | |
| Readiness: every database connected, PostgreSQL over TLS | `07-ready.txt` (`tls: TLSv1.x` per service) | |
| `/internal*` and `/metrics*` are 404 through the ALB; task IPs do not answer | `08-internal-blocked.txt` | |
| One journey: order → label → carrier event, through every service and the workers | `09-journey.txt` | |
| One correlation ID in every service's logs, one Logs Insights query, followed to the worker | `10-logs-insights.txt`, `10-logs-insights.png` | |
| AWS metric baseline per service | `11-metrics-baseline.md` | |
| Production refuses an unencrypted database connection | `postgres-tls.test.js` in all three services (CI) | |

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
| Exact AWS message | `__________` |
| Where it was found | ECS → Clusters → shiphub → Services → api → Tasks → Stopped → Stopped reason; also the service's Events tab |
| Why | the execution role asks SSM for that name when the task starts; SSM answers ParameterNotFound, so the container is never created |
| What ECS did | circuit breaker marked the deployment `FAILED` after `__` failed tasks and rolled back to `shiphub-api:__`; the old task kept serving (minimum healthy 100 %) |
| Fix | `deploy.sh fix-ssm`: the good revision back, the broken one deregistered |
| Time to detect / to recover | `__` min / `__` min |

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
| Stack created → deleted (from `timings.log`) | `__ h __ min` |
| Cost Explorer, that day, grouped by service (next day) | `$____` (`14-cost.png`) |
| Measured cost per hour | `$____` |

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
