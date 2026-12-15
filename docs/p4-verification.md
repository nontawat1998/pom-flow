# P4 verification

Run date 2026-12-15. Application baseline `3d1ff3f`. All business data used in these checks was synthetic.

## Local load check

Run `pnpm qa:load` from the repository root after installing workspace dependencies. The test builds the DB package and uses the existing in-memory PGlite fixture. It needs no external credentials. It also runs during `pnpm verify`.

The two organizations have 10,000 and 10 matching invoice headers with overlapping numbers. Four warm-up reads precede the measured requests. Each batch cycles through the first, middle and final pages of the larger tenant (owner and reviewer) and the smaller tenant's first page (its owner). The authenticated Express requests must return HTTP 200, the exact total, page length, organization and descending number sequence. An incorrect response fails the test regardless of speed.

| Simultaneous requests | Samples | Median ms | p95 ms | Max ms | Requests/s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 40 | 53 | 84 | 88 | 19 |
| 4 | 40 | 230 | 314 | 319 | 16 |
| 8 | 40 | 492 | 510 | 516 | 16 |

These are standalone Windows results with Node 22.19. Timings cover Supertest request and response handling. Throughput also includes assertions between batches. The test uses nearest-rank percentiles and reports timing without a machine-dependent CI threshold. PGlite serializes database work, so increasing concurrency mainly increased waiting time. Compare repeated runs on the same hardware before tuning.

## Development exercise

The authorized Neon development target matched the previously recorded endpoint fingerprint and passed the migration journal and table readiness checks. The QA harness injected transaction-scoped repositories into the local Express app. A temporary fixture owner provisioned a new organization and added a separate reviewer. The outer transaction was rolled back. A subsequent lookup found zero matching accounts.

- Through the API, create and approve a supplier bill and customer invoice for THB 10,000 each. Require a separate reviewer. Verify the reviewer cannot read payment balances (403).
- In Chrome, select the approved bill for a payment voucher and the invoice for a receipt. Verify the full outstanding amount is prefilled. Record THB 4,000 each, issue and approve the matching documents, check THB 6,000 remaining, reverse each payment and check THB 10,000 remaining and cancelled proofs. Both directions passed.
- Check in, reject a duplicate check-in, then check out. Deny payroll writes for the reviewer. For a past month with one missed scheduled day, verify 30,000 base less 1,000 absence plus 50 additions less 20 deductions gives THB 29,030. Close the statement. All checks passed.

Five sequential reads per API after one warm-up each gave the following elapsed times in milliseconds. Session, list and detail alternated the two users. Balance used the owner.

| API | Median | Range |
| --- | ---: | ---: |
| Session | 278 | 274–282 |
| Documents | 327 | 322–341 |
| Invoice detail | 589 | 581–601 |
| Invoice balance | 420 | 417–433 |

The Chrome settlement exercise forwarded requests through Supertest using a fixture session, with calls serialized on the transaction. A separate local Chrome check used two loopback ports, the static export and Express with PGlite. Both users signed in, entered their workspace automatically, retained the HttpOnly session after reload and lost the cookie at logout.

The development checks were one-off exercises. CI runs the local fixture only. These measurements exclude production networking, durable commits and multi-instance load. A capacity decision still requires an isolated production-like environment and an agreed traffic mix and latency target.
