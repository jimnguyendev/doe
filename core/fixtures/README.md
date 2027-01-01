# Fixtures

Files made by or taken from other products. They are test data and are not edited.

| Files | From | Licence |
| --- | --- | --- |
| `curl/chrome.json` | Chrome's own expected "Copy as cURL" outputs, string literals extracted from `front_end/panels/network/NetworkLogView.test.ts` in github.com/ChromeDevTools/devtools-frontend (`main`, 2027-01-01) | BSD-3-Clause, The Chromium Authors. The one case that expects Chrome to refuse a URL is left out |
| `curl/hoppscotch.json` | commands in `hoppscotch-common/src/helpers/curl/__tests__/curlparser.spec.js`, github.com/hoppscotch/hoppscotch | MIT |
| `curl/yaak-chrome-multipart.sh` | `plugins/importer-curl/tests/index.test.ts`, github.com/mountain-loop/yaak | MIT, Yaak |
| `postman/bruno-*` | `e2e/tests/import/postman/fixtures` and `e2e/tests/environments/import-environment/fixtures`, github.com/usebruno/bruno | MIT, Anoop M D, Anusree P S and Contributors |
| `postman/yaak-*` | `plugins/importer-postman*/tests/fixtures`, github.com/mountain-loop/yaak | MIT, Yaak |
| `postman/newman-*` | `test/integration`, github.com/postmanlabs/newman | Apache-2.0, Postman |
| `openapi/bruno-*` | `e2e/tests/import/openapi/fixtures`, github.com/usebruno/bruno | MIT |
| `openapi/yaak-petstore.yaml` | `plugins/importer-openapi/tests/fixtures`, github.com/mountain-loop/yaak (the Swagger Petstore document) | MIT, Yaak |
| `openapi/httpbin.yaml`, `openapi/nasa-apod.yaml` | the APIs.guru directory, copied from Yaak's `real-world` fixtures, which list their URLs | CC0-1.0 (APIs.guru) |
| `har/chrome.har` | Chrome 159's own HAR writer (`models/har` of its DevTools, driven over the debugging port), a page of ours with made-up credentials, 2027-01-01 | ours |
| `har/playwright.har` | the same page recorded by Playwright 1.66 | ours |
| `har/yaak-proxy.har` | `crates-proxy/yaak-proxy-lib/tests/fixtures/export.har`, github.com/mountain-loop/yaak | MIT, Yaak |
| `insomnia/insomnia-v*` | `e2e/tests/import/insomnia/fixtures`, github.com/usebruno/bruno | MIT |
| `insomnia/insomnia-oauth.yaml` | `packages/insomnia-smoke-test/fixtures/oauth.yaml`, github.com/Kong/insomnia (`develop`, 2027-01-02) | Apache-2.0, Kong |
| `bruno/request.bru`, `bruno/oauth2/` | `packages/bruno-lang/v2/tests/fixtures` and the `.bru` files and `bruno.json` of `packages/bruno-tests/collection_oauth2`, github.com/usebruno/bruno | MIT |
| `http/eshop-catalog.http` | `src/Catalog.API/Catalog.API.http`, github.com/dotnet/eShop | MIT |
| `http/restclient-*` | the examples in the README of github.com/Huachao/vscode-restclient, each as a file | MIT |
| `http/dot-http-response-handler.http` | the example of a response handler in the README of github.com/bayne/dot-http | Apache-2.0 |
| `laravel/*` | what `dd()` and `dump()` of Laravel 13.50 send, captured from `php artisan serve` (2027-01-01) | MIT, Symfony's VarDumper |
