# Day 41: deploy ShipHub to ECS on Fargate and verify it in CloudWatch

## Summary

ShipHub ran in AWS (`ap-southeast-2`) on ECS Fargate for `__ h __ min`, was
verified end to end, broken on purpose, and torn down the same day. Nothing
billed per hour remains (`13-teardown.txt`).

- **Infrastructure as code:** `infra/shiphub.yml` (CloudFormation). It creates:
  - ECR repositories with immutable tags
  - one log group per service, with retention
  - an execution role and one least-privilege task role per service
  - the security group chain: internet → ALB → tasks → RDS
  - the ALB, whose target group checks `/health/ready`
  - RDS PostgreSQL with `rds.force_ssl`
  - the cluster and Cloud Map
- **Secrets** are in SSM Parameter Store and referenced by name only. RDS reads its own password from SSM.
- **Images** were built once for `linux/amd64`, tagged with commit `__________`.
- **Order of the deploy:**
  1. the offline plan check
  2. the task definitions are registered
  3. the migrations run as one-off tasks
  4. the services are created, but only after every migration exits 0, with the circuit breaker and rollback on
- **PostgreSQL over TLS** with the server certificate verified against the AWS RDS CA bundle. Production refuses an
  unencrypted connection with a clear message (`postgres-tls.test.js` in all three services). Docker Compose is unchanged.

## Cost

| | |
|---|---|
| Billed per hour | 6 Fargate tasks, 8 public IPv4 addresses, the ALB, RDS `db.t4g.micro` |
| Estimated | ≈ $0.20 / hour |
| Measured (Cost Explorer) | `$____` for `__ h` = `$____ / hour` |
| Budget | `$__` / month with an email alert, created before anything else (`01-budget.png`) |

## Evidence (`evidence/day-41/`, account ID masked)

| Requirement | File |
|---|---|
| Desired tasks running, rollouts completed | `05-services.txt`, `05-services.png` |
| ALB targets healthy | `06-targets.txt`, `06-targets.png` |
| Readiness shows every database connected (TLS) | `07-ready.txt` |
| Internal paths unreachable from outside | `08-internal-blocked.txt` |
| Journey order → label → carrier event, through every service and worker | `09-journey.txt` |
| One correlation ID across every service in one Logs Insights query | `10-logs-insights.txt`, `10-logs-insights.png` |
| AWS metric baseline per service | `11-metrics-baseline.md` |
| Deliberate failure: AWS message, where it was found, the fix | `12-break.txt`, `12-break.md` |
| Nothing billed per hour remains | `13-teardown.txt`, `13-teardown.png` |
| Command order and timings | `runbook.md`, `timings.log` |

## Deliberate failure

The api task definition was pointed at `/shiphub/prod/api/jwt-secret-TYPO`. The
new tasks stopped with `__________` (found under ECS → api → Tasks → Stopped →
Stopped reason). The circuit breaker rolled back to the previous revision after
`__` minutes while the old task kept serving. The fix was `deploy.sh fix-ssm`.

## Code changes

- `shiphub-api`, `shiphub-tracking`, `shiphub-carrier`:
  - `PGSSLMODE` / `PGSSLROOTCERT` in each config
  - the RDS CA bundle in each image
  - `tls` logged from `pg_stat_ssl` on connect
  - `application_name` fixed in tracking and carrier
- `shiphub-api/seeders/seller-seeder.js`: refuses the default demo password in production.
- `deploy/`:
  - TLS settings in all task definitions
  - the one-off `api-demo-seed` task
  - queue names corrected to the real queues
  - `deploy:check` now also checks the TLS settings, the CA bundle in each Dockerfile, and that the
    CloudFormation template matches the plan
  - `deploy.sh`, `verify.sh`, `teardown.sh`, `journey.mjs`
- `infra/shiphub.yml`: new.

## How to check

- [ ] `npm test` in `shiphub-api`, `shiphub-tracking`, `shiphub-carrier`
- [ ] `npm run deploy:check && npm run deploy:check:test`
- [ ] `npm run dev`, then `curl localhost:3000/health/ready`: the laptop still runs without TLS
- [ ] CI green
- [ ] No secret, connection string or unmasked account ID in this PR or its screenshots

## Known gaps

- `__________`
