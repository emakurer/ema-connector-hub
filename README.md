# EMA Kurer ApS — Wave 3A E-Commerce Integrations

Lokalt bygget og verificeret Wave 3A-pakke (klar til deploy på `hub.emakurer.dk` og Zapier CLI-udgivelse efter GO):

1. **`hub/` — EMA Universal Connector Hub** (Node.js + TypeScript + Express, port `3095`)
   - Delt `@ema/connector-core` mod `https://api.emakurer.dk/api/v1` (Sjælland-dækning, cut-off, tørpakke/≤11 kg-tjek, HMAC, AES-256-GCM-krypteret tenant-store, idempotent ordre-ingest).
   - Multi-tenant adaptere til alle 7 Wave 3A-platforme:
     1. **HostedShop-familien** (SmartWeb, ScanNet Webshop, Wannafind, DanDomain Webshop)
     2. **DanDomain Classic**
     3. **Shoporama**
     4. **Quickbutik**
     5. **Ecwid** (inkl. live checkout-rate endpoint `POST /rates/ecwid/:tenantId`)
     6. **Squarespace**
     7. **One.com**
   - Inkl. `Dockerfile`, `docker-compose.yml` og `.env.example`.

2. **`zapier/` — EMA Kurer Zapier App** (Zapier Platform CLI)
   - Custom `X-EMA-API-Key` auth mod `GET /api/v1/health`.
   - Actions: **Create Shipment**, **Cancel Shipment**.
   - Searches: **Track Shipment**, **Get Label URL / PDF**.
   - Trigger: **Parcel Status Updated**.
