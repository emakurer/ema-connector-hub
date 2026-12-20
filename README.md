# EMA Kurer ApS — Universal E-Commerce Connector Hub

Multi-tenant integrationshub til EMA Kurer ApS (`emakurer.dk`, support: `kontakt@emakurer.dk`).

## 1. `hub/` — EMA Universal Connector Hub (port `3095`)
- Delt `@ema/connector-core` mod `https://api.emakurer.dk/api/v1` (Sjælland-dækning, cut-off, tørpakke/≤11 kg-tjek, HMAC-verificering, AES-256-GCM-krypteret tenant-store, idempotent ordre-ingest).
- Dansk 3-trins opsætningsside på `GET /setup` (og `GET /`) med **"Test forbindelse"**-knap samt `GET /platforms`.
- Multi-tenant adaptere til **17 e-commerce-platforme**:
  - **Wave 3A (7 platforme):** HostedShop (SmartWeb, ScanNet Webshop, Wannafind, DanDomain Webshop), DanDomain Classic, Shoporama, Quickbutik, Ecwid (inkl. live checkout-rate `POST /rates/ecwid/:tenantId`), Squarespace, One.com.
  - **Wave 4 (10 platforme):** DynamicWeb (9/10), Umbraco Commerce (inkl. Vendr), nopCommerce, Abicart (Textalk), Mystore, Big Cartel, ShopWired, thirty bees, VirtueMart (Joomla), Magento 1 (OpenMage).

## 2. `zapier/` — EMA Kurer Zapier App
- Custom `X-EMA-API-Key` auth mod `GET /api/v1/health`.
- Actions: **Create Shipment**, **Cancel Shipment**.
- Searches: **Track Shipment**, **Get Label URL / PDF**.
- Trigger: **Parcel Status Updated**.
