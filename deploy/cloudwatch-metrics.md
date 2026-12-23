# Metrics sent to CloudWatch (Day 42)

Each service already serves Prometheus metrics on `/metrics` (port 3000 on
the api, 4000 on the carrier, 9464 on the workers). In AWS, the ADOT
collector sidecar in the same task scrapes `localhost` and sends a **short
allow-list** to CloudWatch as embedded metric format (EMF) log lines, in the
namespace `ShipHub`. Everything else on `/metrics` (default `process_*` and
`nodejs_*`, HTTP route histograms, cache, search) stays local: Prometheus
reads it on a laptop, and CloudWatch never bills for it.

`/metrics` stays private: the collector reads it over `localhost` inside the
task, and the ALB listener rule answers `/metrics*` with a fixed 404, so a
request from the internet never reaches a container. `verify.sh internal`
checks that rule.

## Rules

- **Only four dimension names:** `service`, `status`, `carrier` and `outcome`.
  Each one comes from a fixed set in the code (`carrierLabel`, `statusLabel`,
  outcome constants); anything else becomes `unknown` before it reaches a
  counter.
- **Never a route, user, seller, order, shipment or correlation ID.** These
  belong in logs and traces, where they are searchable at no cost per value.
- A metric's cost is set by how many **dimension combinations** CloudWatch
  sees, not by the number of data points. Every new value adds a new metric.

## The list

| Metric (CloudWatch name) | From | Dimensions | Possible combinations | What it answers |
|---|---|---|---|---|
| `shiphub_orders_created_total` | api | service, outcome (created, replayed, rejected, failed) | 1 × 4 = **4** | Orders per minute; are creations failing? |
| `shiphub_labels_purchased_total` | api | service, carrier (MOCK_EXPRESS, SWIFT_POST, unknown), outcome (purchased, replayed, rejected, failed) | 1 × 3 × 4 = **12** | Labels bought per carrier; is a carrier failing? |
| `shiphub_graphql_operations_total` | api | service, outcome (success, error) | 1 × 2 = **2** | GraphQL errors behind HTTP 200, which the ALB cannot see |
| `shiphub_webhook_processing_duration_seconds` (count) | api-worker | service, carrier, outcome (success, duplicate, failure) | 1 × 3 × 3 = **9** | Carrier updates applied to orders, and failures |
| `shiphub_carrier_webhook_deliveries_total` | carrier-worker | service, carrier, outcome (delivered, failed) | 1 × 3 × 2 = **6** | Is the carrier reaching the api's webhook? |
| `shiphub_carrier_status_changes_total` | carrier-worker | service, carrier, status, **only** DELIVERED, DELIVERY_ATTEMPT_FAILED, RETURNED | 1 × 3 × 3 = **9** | Shipments delivered; delivery failures |
| `up` (made by the collector's scrape) | every collector | service | 6 × 1 = **6** | Is each task alive and reporting? Feeds the `shiphub-telemetry-missing` alarm |
| **Total, worst case** | | | **48** | |

In practice the `unknown` carrier and most failure outcomes never appear, and
CloudWatch bills only combinations that receive data. A healthy run creates
about 21 metrics (15 plus the 6 `up`).

The carrier status counter has 12 statuses in the code. The collector keeps
only three of them (a `label_matchers` regex in the ADOT config). All 12 would
cost 36 metrics instead of 9, to show numbers no dashboard needs.

### Counters arrive as deltas, the histogram as a running total

Seen in AWS on Day 42: the EMF exporter turns each **counter** into "new
since the last scrape" (6, 1, 0, 0, 7 per minute), but sends the
**histogram** `shiphub_webhook_processing_duration_seconds` as a running
total: its SampleCount stays at 11 every minute after 11 webhooks. Two
consequences:

- Level 4 counts only the **increase** of the histogram inside the run's
  window (`cumulative: true` in `telemetry-check.mjs`). Summing it, as at
  first, reported 21 processed webhooks for 7, and would have passed in any
  window after the first webhook since the task started.
- The dashboard's business tiles show counter totals for the selected time
  range; the histogram is not one of them, since its total over a range has
  no meaning.

### What comes free from AWS (not custom metrics)

| Signal | Namespace | Used for |
|---|---|---|
| Requests, 5xx, `TargetResponseTime` p50/p90/p99 | `AWS/ApplicationELB` | Front door: requests, errors, latency percentiles |
| `HealthyHostCount` per target group | `AWS/ApplicationELB` | Healthy tasks for api, tracking-api and carrier |
| `CPUUtilization`, `MemoryUtilization` per service | `AWS/ECS` | Each service's CPU and memory (Container Insights stays off) |
| `ApproximateNumberOfMessagesVisible`, `ApproximateAgeOfOldestMessage` | `AWS/SQS` | The queue and its DLQ |

Latency percentiles come from the ALB, not from our histograms. That gives
the front-door p99 at no cost and keeps the custom list short.

## What it costs

CloudWatch list prices (check the
[pricing page](https://aws.amazon.com/cloudwatch/pricing/) for
ap-southeast-2 before relying on them):

- **Custom metric:** about $0.30 per metric per month for the first 10,000,
  charged per hour that the metric receives data (about $0.00041 per metric
  per hour).
- **EMF:** each data point is a log line. It is billed as log ingestion per GB
  plus storage, with no `PutMetricData` API charges. Our lines are about 1 KB
  each, every 60 s from each of 5 tasks. That is about 7 MB a day, which is
  cents.
- **Alarms:** about $0.10 per standard alarm per month. The stack creates 3 (the two DLQ alarms existed before Day 41 and are reused, not duplicated); the telemetry alarm uses metric math over 6 metrics, so it costs about $0.60/month.
- **Dashboard:** the first 3 dashboards per account are free.

| Case | Metrics | Cost |
|---|---|---|
| Today's lab (about 8 hours, about 21 metrics) | 21 | 21 × 8 × $0.00041 ≈ **$0.07** |
| Worst case for a month | 48 | 48 × $0.30 ≈ **$14.40/month** |
| **The mistake this avoids:** a `route` dimension on HTTP metrics, while scanners hit 5,000 unique URLs | 5,000+ | 5,000 × $0.30 ≈ **$1,500/month** |

The same mistake with a `user` or `order` dimension grows with every
customer. That is why those values go in logs (searchable by correlation ID
in Logs Insights) and in X-Ray annotations, not in metric dimensions.

## Business numbers on the dashboard

- **Orders:** `shiphub_orders_created_total`, outcome=created
- **Labels:** `shiphub_labels_purchased_total`, outcome=purchased, by carrier
- **Delivered:** `shiphub_carrier_status_changes_total`, status=DELIVERED
- **Failures:** the same counters with outcome=rejected|failed|failure, plus
  status=DELIVERY_ATTEMPT_FAILED and the DLQ depth

## Locally

Prometheus scrapes the same `/metrics` (see
`monitoring/prometheus/prometheus.yml`, which now includes `shiphub-carrier`
and `shiphub-carrier-worker`). The allow-list applies only to CloudWatch.
