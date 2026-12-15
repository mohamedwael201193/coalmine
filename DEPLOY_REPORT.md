# Coalmine deploy report

- Relayer (Render, free, node, rootDir relayer): https://coalmine-relayer.onrender.com  (service id srv-dcg85c8473hc739bejf0)
  - build `npm ci && npm run build`, start `npm start`, health check `/health`
  - Env set: RELAYER_MNEMONIC (secret), RELAYER_ALLOWED_ORIGINS=https://coalmine-drab.vercel.app, NODE_VERSION=20
  - GET /health -> {"ok":true}; GET /status -> chainId onyx-1, realm drillvault (v1; set RELAYER_REALM to the v2 coaldrill path, see gno/DEPLOY_V2.md), relayer g179ux0j..., balance 29.9 GNOT, height ~1865656
  - Note: auto-deploy is off; env changes need a manual deploy.
- Web (Vercel project "coalmine", production): https://coalmine-drab.vercel.app
  - /, /try, /app, /judges all HTTP 200 (web/vercel.json SPA rewrite added, uncommitted)
  - Project env (production+preview): VITE_RELAYER_URL, VITE_NAMESPACE, VITE_RPC_TESTNET, VITE_RPC_MAINNET
  - Built JS chunk assets/Try-*.js contains https://coalmine-relayer.onrender.com
- CORS preflight (OPTIONS /attempt): Origin https://coalmine-drab.vercel.app -> 204, access-control-allow-origin: https://coalmine-drab.vercel.app; Origin https://evil.example -> 204 with no allow-origin header.
