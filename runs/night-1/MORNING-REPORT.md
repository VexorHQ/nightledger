# Morning Close Packet (simulasi)

## Totals
- Gross Payments: 39999
- Fees: 1215
- Refunds: 5000
- **Net: 33784**

## Reconciliation Status
- Unresolved Exceptions: **6**

### Open Exceptions (1)
- [late_arrival] The fee event &#039;evt_fee_2&#039; for business ID &#039;fee_2&#039; arrived approximately 370 minutes after the recorded business time (2026-12-20T01:05:00.000Z). The system flagged this as a late arrival exception because it exceeded the expected processing window. The delay originates from the &#039;synthetic-provider&#039; upstream system. (Evidence: evt_fee_2)

### Needs Review / Belum Terbukti (5)
- [payment_without_order] Payment pay_4 for unknown order ord_missing | Investigation failed: Provider did not return a structured investigation record
- [fee_mismatch] Actual fee 200 != expected 145 | Investigation failed: Provider did not return a structured investigation record
- [duplicate_delivery] Duplicate delivery for refund ref_1 | Investigation failed: Provider did not return a structured investigation record
- [over_refund] Refund 26000 exceeds payment remaining 25000 | Investigation failed: Provider did not return a structured investigation record
- [unpaid_order] Order ord_4 has no payment | Investigation failed: Provider did not return a structured investigation record

## Run & Recovery History
- Run ID: night-1
- Started: 2026-12-21T11:57:47.262Z
- Last Heartbeat: 2026-12-21T18:28:09.003Z
- Recoveries: 1
