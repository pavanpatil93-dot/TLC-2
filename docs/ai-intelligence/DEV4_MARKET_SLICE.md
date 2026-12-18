# DEV 4 — Verified market intelligence and commercial calculators

This slice **does not** publish data or create estimates. It uses already-approved commercial inventory records only.

- `server/market/verifiedAskingBenchmarks.ts`: building-level, transaction-specific median **asking** price per verified recorded built-up square foot. Requires approved, active, verified, available commercial records; rejects price-on-request and missing area/price; de-duplicates by property code. Suppresses rates for fewer than three priced listings while retaining the sample count. These are **not** closed-transaction market rates.
- `server/market/commercialCalculators.ts`: deterministic built-up PSF, gross/net rental yield, escalation, brokerage and tenant occupancy costs. All inputs explicit, no synthetic benchmarks; refundable security deposit is disclosed but excluded from non-refundable expenditure.
- `tests/dev4-market-intelligence.test.ts`: synthetic test fixtures only, no customer data.

Follow-up integration: connect the market summaries to authenticated Super Admin views using only server-authorized inventory, and the calculators to the public decision-support screen. Do not expose owner contacts or on-request prices through API output.

**Important:** Existing `server/ai/*` files include the seven Gemini capabilities and have not been altered in this slice. Production Gemini enablement, integration acceptance, and actual live model/free-tier confirmation are not claimed.
