---
type: llm
---

PASS if the answer uses MarketplaceService.ProcessReceipt on the server, records the PurchaseId before returning PurchaseGranted, returns NotProcessedYet when data is not loaded or saving failed, and never grants from a client signal.
FAIL if it grants coins from the client or omits duplicate protection.
