---
name: monetization
description: Add monetization to a Roblox game correctly - developer products, game passes, subscriptions, ProcessReceipt with idempotent grants, server-side ownership checks, and policy compliance. Use when the user wants purchases, VIP passes, currency packs or premium benefits. Not for setting prices in production without the owner (changes go through the owner) or for economy balancing math only (rgblox:architecture covers server state).
---

# Monetization

Check MarketplaceService and policy APIs with the API-currency protocol (`rgblox:luau-core`) before writing code;
purchase flows and policies change. Roblox's monetization docs and Studio's `skill` tool are the source of truth.

## Rules

1. **The server grants.** Purchases are confirmed only in `MarketplaceService.ProcessReceipt` (developer products) or
   by server-side ownership checks (game passes, `UserOwnsGamePassAsync`). Never grant on a client signal.
2. **ProcessReceipt is idempotent.** Record each `PurchaseId` as granted (in the player's DataStore profile or a
   dedicated store) before returning `PurchaseGranted`; on retry with a known `PurchaseId`, return
   `PurchaseGranted` without granting again. Return `NotProcessedYet` when the player's data is not loaded or the
   save failed, so Roblox retries.
3. **One ProcessReceipt** callback for the whole game, set once on the server.
4. **Prices and products are configuration owned by the owner.** Creating or changing products/passes through Open
   Cloud is a write with real money effects: show before/after and get explicit approval (see `rgblox:open-cloud`;
   in handoff, write without asking and report before/after).
5. **Policy.** Respect `PolicyService` results (e.g. paid random items restrictions by region), disclose odds for
   random rewards, no misleading prompts, no pay-to-win claims that misrepresent. Follow Roblox's monetization and
   advertising standards.
6. **Testing.** Studio test purchases do not charge Robux; test ProcessReceipt retries by simulating a failed save.

## Shape

- `src/shared/Products.luau`: product/pass ids and what they grant (typed table).
- `src/server/Services/PurchaseService.luau`: ProcessReceipt, pass checks on join, grant functions.
- Client: only calls `PromptProductPurchase` / `PromptGamePassPurchase` and shows server-confirmed state.
