# Day 41: step-by-step guide

Follow this guide from top to bottom. Each step says **who** does it:
- **Claude** means a code change in the repo.
- **You** means you do it in a browser or a terminal.

Region everywhere: **Asia Pacific (Sydney) `ap-southeast-2`**. In the AWS Console, check the
region menu in the top-right corner before every step.

> Rules for the whole day
> - Never put a password, key or connection string in a file in the repo, a screenshot, a log or the PR.
> - Before saving a screenshot, cover the 12-digit account ID (paint or blur).
> - Start a stopwatch now. Write each step's start and end time in `evidence/day-41/runbook.md`.

---

## Phase 0: Get the repo ready (about 15 min)

### Step 1. Commit the leftover refactor work (You)
```sh
cd ~/projects/shiphub-capstone
git checkout refactor/api-folder-structure
git status                      # shows ARCHITECTURE.md, deploy/*.md modified
git add ARCHITECTURE.md deploy/README.md deploy/iam/README.md deploy/telemetry.md
git commit -m "docs: update paths after api folder refactor"
git push
```
Then on **GitHub → Pull requests → New pull request**, choose `refactor/api-folder-structure` → `main`.
Wait for CI to pass, then **Merge**.

### Step 2. Create the Day 41 branch (You)
```sh
git checkout main && git pull
git checkout -b day-41
```

### Step 3. Write down the decisions (You)
Open `deploy/open-decisions.md` and mark these as **Decided**:
- **D1:** `ap-southeast-2`, the account that already has the SQS queues and the S3 bucket
- **D2:** 2 public subnets, no NAT gateway, tasks get a public IP
- **D3:** MongoDB Atlas M0 (free)
- **D13:** CloudFormation (`infra/shiphub.yml`)

---

## Phase 1: Code changes (Claude writes, you review, about 3 h)

### Step 4. PostgreSQL TLS (Claude) ✅ done
In api, tracking and carrier, `src/.../config/postgres.js`:
- With `PGSSLMODE=verify-full`, the code connects with `ssl: { ca: <RDS bundle>, rejectUnauthorized: true }`.
- When `NODE_ENV=production` and TLS is off, startup stops with this message:
  `PGSSLMODE: production refuses an unencrypted PostgreSQL connection; set PGSSLMODE=verify-full and PGSSLROOTCERT to the AWS RDS CA bundle`.
- Each Docker image gets the AWS bundle `global-bundle.pem` at `/app/certs/rds-global-bundle.pem`.
- A new test covers this.
- Compose does not set `PGSSLMODE`, so the laptop keeps working as before.
- `application_name` becomes the real service name.

### Step 5. CloudFormation template (Claude) ✅ done
`infra/shiphub.yml` creates:
- a VPC with 2 public subnets and 2 private DB subnets
- 3 security groups in a chain: ALB → tasks → RDS
- the ALB, with its target group on `/health/ready` and a 404 rule for `/internal*` and `/metrics*`
- RDS PostgreSQL 16 with `rds.force_ssl=1`
- 4 ECR repos (immutable tags)
- 9 log groups with retention
- an execution role and 6 task roles
- the ECS cluster
- Cloud Map `shiphub.local`
- the String SSM parameters it knows: the RDS host, the queue URLs, the bucket and `WEB_ORIGIN`

It reuses your existing SQS queues (`shiphub-queue`, `tracking-result-queue`) and labels bucket.
`npm run deploy:check` checks it against the task definitions.

### Step 6. Scripts (Claude)
In `deploy/scripts/`:
- `deploy.sh`: build → push → register → migrate → check exit code → create services
- `verify.sh`
- `logs-query.sh`
- `teardown.sh`

### Step 7. Runbook and PR templates (Claude)
`evidence/day-41/runbook.md` and `evidence/day-41/PR.md`, with blanks for you to fill in.

### Step 8. Check that nothing broke (You)
```sh
docker compose up -d --build                 # whole stack must start
curl -s localhost:3000/health/ready          # every database "up"
cd shiphub-api && npm test && cd ..
cd shiphub-tracking && npm test && cd ..
cd shiphub-carrier && npm test && cd ..
npm run deploy:check && npm run deploy:check:test
docker compose down
git add -A && git commit -m "feat(deploy): day 41 infra, tls, scripts"
git push -u origin day-41
```
On **GitHub → Actions**, wait until the CI run for `day-41` is green.

---

## Phase 2: Set up AWS (all on one day, about 1 h)

### Step 9. Install and log in to the AWS CLI (You)
```sh
aws --version                       # needs v2
aws configure sso                   # or: aws configure (only if your course gives you keys)
aws sts get-caller-identity         # shows your account, which proves login works
export AWS_REGION=ap-southeast-2
export AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
```

### Step 10. Budget with an email alert (You, do this before creating anything)
1. AWS Console → search **Billing and Cost Management** → left menu **Budgets** → **Create budget**.
2. Choose **Use a template** → **Monthly cost budget**.
3. Budget name: `shiphub-day41`. Amount: `10` USD. Email: your email.
4. Click **Create budget**.
5. Open the budget → **Alerts** tab. Check there is an alert at **85% actual**.
   Add one at **50% forecasted** (Edit → Add alert threshold).
6. 📸 Take a screenshot of the budget page → `evidence/day-41/01-budget.png`, with the account ID masked.

### Step 11. MongoDB Atlas M0 (You)
1. Go to https://cloud.mongodb.com → sign up or log in → **Create** a project named `shiphub`.
2. **Create a cluster** → **M0 Free** → Provider **AWS**, Region **Sydney (ap-southeast-2)** →
   name `shiphub` → **Create Deployment**.
3. Database user: username `shiphub`, then **Autogenerate Secure Password**. Copy the password into a password manager, never into a file.
4. Left menu **Network Access** → **Add IP Address** → **Allow access from anywhere** (`0.0.0.0/0`) → Confirm.
   This is needed because Fargate public IPs change. Atlas always uses TLS.
5. **Database** → **Connect** → **Drivers** → copy the URI. It looks like
   `mongodb+srv://shiphub:<password>@shiphub.xxxx.mongodb.net/`.
   Add the database name `shiphub` after the `/`:
   `...mongodb.net/shiphub?retryWrites=true&w=majority`.

### Step 12. Put the secrets in SSM Parameter Store (You, before the stack)
RDS reads its master password from SSM when the stack creates it, so the secrets go in first.
None of these commands prints a value.
```sh
P=/shiphub/prod
put() { aws ssm put-parameter --name "$1" --type SecureString --value "$2" --overwrite >/dev/null && echo "ok $1"; }

# RDS password: hex only, because RDS refuses / @ " and spaces
put $P/postgres/root-password              "$(openssl rand -hex 24)"

read -rs -p "Atlas URI: " MURI; echo; put $P/mongodb/uri "$MURI"; unset MURI

put $P/api/jwt-secret                      "$(openssl rand -hex 32)"
put $P/api/auth-private-key                "$(openssl genrsa 2048 2>/dev/null | base64 -w0)"
put $P/shared/internal-api-key             "$(openssl rand -hex 32)"
put $P/carrier/mock-express-api-key        "$(openssl rand -hex 24)"
put $P/carrier/swift-post-api-key          "$(openssl rand -hex 24)"
put $P/carrier/mock-express-webhook-secret "$(openssl rand -hex 32)"
put $P/carrier/swift-post-webhook-secret   "$(openssl rand -hex 32)"
```
That makes 9 SecureStrings. The other 5 parameters are Strings that the stack creates in step 13.
Check that the 9 names exist. This lists names only, never values:
```sh
aws ssm get-parameters-by-path --path /shiphub/prod --recursive --query "Parameters[].Name"
```
In the Console, **Systems Manager** → **Parameter Store** shows the same names.

### Step 13. Deploy the infrastructure stack (You)
You need two values:
- `LABELS_BUCKET`: your existing labels bucket. Find it under **S3** → Buckets → the name starting with `shiphub-shipment-labels`.
- `WEB_ORIGIN`: the API refuses a non-HTTPS origin in production. The web app is not deployed today (decision D6),
  so use a placeholder such as `https://shiphub-web.invalid`. `curl` and the journey don't use CORS, so they still work.

```sh
LABELS_BUCKET=<your labels bucket name>     # do not commit it: it contains the account ID
aws cloudformation deploy \
  --stack-name shiphub \
  --template-file infra/shiphub.yml \
  --capabilities CAPABILITY_NAMED_IAM \
  --tags Project=shiphub \
  --parameter-overrides LabelsBucketName=$LABELS_BUCKET WebOrigin=https://shiphub-web.invalid
```
You can also use the Console: **CloudFormation** → **Create stack** → **With new resources** → **Upload a template file** →
`infra/shiphub.yml` → fill in `LabelsBucketName` and `WebOrigin` → Next → Next → add the tag `Project=shiphub` →
tick **I acknowledge that AWS CloudFormation might create IAM resources with custom names** → **Submit**.

- RDS makes this take about 10–15 min. Watch **CloudFormation → shiphub → Events**.
- When the status is `CREATE_COMPLETE`, open the **Outputs** tab. It lists the subnets, the tasks security group,
  the target group ARN, the ALB DNS name, the RDS endpoint and the Cloud Map ARNs. `deploy.sh` reads these by itself.
- 📸 Screenshot the stack with `CREATE_COMPLETE` → `evidence/day-41/02-stack.png`.
- Write down the time. **Billing per hour starts now.**
- Now all 14 parameters exist: run the `get-parameters-by-path` command from step 12 again.

If the stack fails, open **Events** and find the first `CREATE_FAILED`: its **Status reason** is the real AWS message.
CloudFormation rolls back by itself. Delete the failed stack before trying again:
`aws cloudformation delete-stack --stack-name shiphub`.

## Phase 3: Deploy (about 45 min)

### Step 14. Build and push the images (You)
`deploy.sh build` does this. The commands it runs are:
```sh
export GIT_SHA=$(git rev-parse --short=12 HEAD)
aws ecr get-login-password | docker login --username AWS --password-stdin $AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com
R=$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com
docker buildx build --platform linux/amd64 --target prod    -t $R/shiphub-api:$GIT_SHA              --push shiphub-api
docker buildx build --platform linux/amd64 --target runtime -t $R/shiphub-tracking:$GIT_SHA         --push shiphub-tracking
docker buildx build --platform linux/amd64 --target migrate -t $R/shiphub-tracking-migrate:$GIT_SHA --push shiphub-tracking
docker buildx build --platform linux/amd64                  -t $R/shiphub-carrier:$GIT_SHA          --push shiphub-carrier
```
Check in the Console: **ECR** → **Repositories** → each one has 1 image with the SHA tag, and **Tag immutability: Immutable**.
📸 Screenshot → `evidence/day-41/03-ecr.png`.

### Step 15. Offline check, then register the task definitions (You)
```sh
npm run deploy:check                # must print OK. Stop here if it fails.
./deploy/scripts/deploy.sh register # fills in ${AWS_ACCOUNT_ID}/${GIT_SHA} and registers all 9
```
Console: **ECS** → **Task definitions** shows 9 families `shiphub-*`, at revision 1.

### Step 16. Run the migrations once (You)
```sh
./deploy/scripts/deploy.sh migrate
```
For each of `api-migrate`, `tracking-migrate` and `carrier-migrate`, the script:
1. runs the task with `aws ecs run-task`
2. waits with `aws ecs wait tasks-stopped`
3. reads `containers[0].exitCode`

**If any exit code is not 0, the script stops and creates no services.**
To see why, go to **ECS → Clusters → shiphub → Tasks** → filter **Stopped** → click the task →
**Stopped reason** and the **Logs** tab.
📸 Screenshot the 3 stopped tasks with `Exit code 0` → `evidence/day-41/04-migrate.png`.

### Step 17. Create the services (You)
```sh
./deploy/scripts/deploy.sh services
```
The script creates 6 services with `deploymentCircuitBreaker {enable: true, rollback: true}`, then runs
`aws ecs wait services-stable`, which takes about 5–10 min.
Console: **ECS → Clusters → shiphub → Services**. All 6 should show **Desired 1 / Running 1** and
**Last deployment: Completed**.

---

## Phase 4: Gather the evidence (about 1 h)

Save command output with `| tee evidence/day-41/<name>.txt`, and mask the account ID with
`sed "s/$AWS_ACCOUNT_ID/XXXXXXXXXXXX/g"`. `verify.sh` does both.

### Step 18. Tasks and rollouts (You)
```sh
./deploy/scripts/verify.sh services   # → evidence/day-41/05-services.txt
```
📸 Console screenshot of the Services list → `05-services.png`.

### Step 19. ALB targets are healthy (You)
**EC2** → left menu **Target Groups** → `shiphub-api` → **Targets** tab → status **healthy**.
📸 → `06-targets.png`. `verify.sh targets` saves the same check as text.

### Step 20. Readiness shows every database (You)
```sh
ALB=$(aws cloudformation describe-stacks --stack-name shiphub --query "Stacks[0].Outputs[?OutputKey=='AlbDnsName'].OutputValue" --output text)
curl -s http://$ALB/health/ready | jq . | tee evidence/day-41/07-ready.json
```
postgres, mongo and sqs must all be `up`. For tracking and carrier, which are not public, `verify.sh` runs the check from inside the API task.

### Step 21. Internal paths are blocked from outside (You)
```sh
for p in /internal/items/updated /metrics /internal/carriers/rates-changed; do
  echo "$p → $(curl -s -o /dev/null -w '%{http_code}' http://$ALB$p)"
done | tee evidence/day-41/08-internal-blocked.txt
```
Each one must return `404`.

### Step 22. One journey through every service (You)
1. Pick a correlation ID: `CID=day41-$(date +%s)`.
2. Log in as a seller with `POST /auth/login`, sending the header `x-correlation-id: $CID`, and get the token.
3. Create an order with the GraphQL `createOrder` mutation (same header).
4. Book a shipment and generate the label: api → carrier → S3.
5. The carrier service sends its webhook to the api → SQS → api-worker → tracking-api → tracking-worker.

`verify.sh journey` runs all of this. Save the output to `09-journey.txt`, with no tokens in it.

### Step 23. CloudWatch Logs Insights: one ID across every service (You)
1. Console → **CloudWatch** → left menu **Logs** → **Logs Insights**.
2. **Select log groups**: tick all 6 service groups, `/shiphub/api`, `/shiphub/api-worker`,
   `/shiphub/tracking-api`, `/shiphub/tracking-worker`, `/shiphub/carrier` and `/shiphub/carrier-worker`.
3. Time range: **Last 1 hour**.
4. Paste this query:
   ```
   fields @timestamp, @log, service, event, correlationId, message
   | filter correlationId = "day41-XXXXXXXXXX"
   | sort @timestamp asc
   ```
5. Click **Run query**. You should see lines from every service, ending in the **worker**.
6. 📸 → `10-logs-insights.png`. Also save the query text in the PR.

### Step 24. AWS metrics baseline (You)
**CloudWatch → Metrics → All metrics**. For each metric, pick it, set the period to **1 min**, open the
**Graphed metrics** tab, and write down the average value:

| Service | Namespace → metric |
|---|---|
| each ECS service | **ECS → ClusterName, ServiceName** → `CPUUtilization`, `MemoryUtilization` |
| ALB | **ApplicationELB → Per AppELB** → `RequestCount`, `TargetResponseTime` |
| Queues | **SQS → Queue Metrics** → `ApproximateNumberOfMessagesVisible`, `NumberOfMessagesReceived` |

Put the numbers into a table in `11-metrics-baseline.md`. 📸 one dashboard screenshot.

---

## Phase 5: Break it on purpose, then tear down (about 1 h)

### Step 25. Break one thing (You)
Recommended break: give the api a wrong SSM parameter name.
1. `./deploy/scripts/deploy.sh break-ssm` registers a new api revision that uses
   `/shiphub/prod/api/jwt-secret-TYPO`, then updates the service.
2. Watch **ECS → shiphub → api → Deployments and events**. Tasks will stop with a message like
   `ResourceInitializationError: unable to pull secrets or registry auth: ... ParameterNotFound`.
   Find the full text under **Tasks** → filter **Stopped** → click the task → **Stopped reason**.
3. The circuit breaker **rolls back** to the old revision by itself. Watch for the event
   `(deployment ...) deployment failed: tasks failed to start` followed by the rollback.
4. Write `12-break.md` with:
   - what you broke
   - the exact AWS message
   - where you found it (the menu path above)
   - why it happened
   - the fix: correct the name and re-register

### Step 26. Tear down (You)
```sh
./deploy/scripts/teardown.sh
```
The order:
1. scale the 6 services to 0, then delete them
2. delete the 9 log streams (the stack removes the groups)
3. delete the ECR images
4. `aws cloudformation delete-stack --stack-name shiphub`, then wait (about 10 min, because of RDS)
5. delete the SSM `/shiphub/prod/*` parameters
6. in the Atlas UI, **Terminate** the M0 cluster (optional, it is free)

### Step 27. Prove nothing billed per hour is left (You)
```sh
./deploy/scripts/verify.sh nothing-left | tee evidence/day-41/13-teardown.txt
```
It checks for:
- 0 ECS clusters or tasks
- 0 load balancers
- 0 RDS instances
- 0 public IPv4 addresses (`ec2 describe-addresses` and `describe-network-interfaces`)
- the stack `DELETE_COMPLETE`

📸 **CloudFormation** (filter: Deleted) → `13-teardown.png`. Write down the end time.

### Step 28. Cost per hour (You)
- **Billed per hour** (from ADR 003): Fargate vCPU and memory per task, public IPv4 at $0.005/h each, ALB at about $0.0252/h plus LCU, RDS `db.t4g.micro` at about $0.025/h. The expected total is about $0.20/h.
- **Measured** (the next day): **Billing → Cost Explorer** → Date range: today → Group by **Service** → Granularity **Daily**.
  Divide the total by the hours between steps 12 and 27.
📸 → `14-cost.png`.

---

## Phase 6: Submit (about 30 min)

### Step 29. Fill in the runbook (You)
In `evidence/day-41/runbook.md`, write the start and end time of every step and any problems you hit.

### Step 30. Check for leaked secrets (You)
```sh
git diff main --stat
grep -rnE "$AWS_ACCOUNT_ID|mongodb\+srv://|BEGIN (RSA )?PRIVATE|AKIA[0-9A-Z]{16}" evidence deploy infra || echo "clean"
```
Open every screenshot and check that the account ID is masked.

### Step 31. Open the PR (You)
```sh
git add evidence/day-41 deploy infra
git commit -m "docs(day-41): deploy evidence and runbook"
git push
```
On **GitHub → Pull requests → New**, choose `day-41` → `main`. Paste `evidence/day-41/PR.md` as the description
and wait for CI to pass. **Make sure step 26 is done before you go to sleep.**
