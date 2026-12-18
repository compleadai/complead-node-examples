# complead Node.js examples

A small bank backend (Express 5, TypeScript) that shows how a payment institution or bank uses the complead SDKs
for Node.js:

1. **Screening** a new customer's name and registering the customer when the bank onboards them.
2. **Sending a transaction** for monitoring and acting on its decision.
3. **Sending Signals server events** (`account_created`, `login_success`, `login_failed`, `logout`).

Customers, sessions and transfers live in memory. There is no database, and the password check is a stand-in for the
bank's own authentication.

> The complead API SDKs are in preview (`0.1.0-preview.7`). Names and signatures can still change before the first
> stable release.

## Prerequisites

- Node.js 26 or newer
- A complead API user with OAuth client credentials
- The `source` and `channel` ids of your organization (the `General/Transaction/Metadata` endpoint lists them)
- A transaction rule set key

## Install and run

```bash
export COMPLEAD_CLIENT_ID=<your-client-id>
export COMPLEAD_CLIENT_SECRET=<your-client-secret>
export COMPLEAD_RULE_SET_KEY=<your-rule-set-key>
export COMPLEAD_TRANSACTION_SOURCE=<source-id>
export COMPLEAD_TRANSACTION_CHANNEL=<channel-id>
```

```bash
npm ci
npm run build
npm test
npm start
```

`npm start` stops at startup and names the variable when a required one is missing. Nothing in this repository holds a
credential: every value comes from the environment.

### complead settings

| Variable | Required | Meaning |
|---|---|---|
| `COMPLEAD_CLIENT_ID` | yes | OAuth client id of an API user |
| `COMPLEAD_CLIENT_SECRET` | yes | OAuth client secret of that user |
| `COMPLEAD_RULE_SET_KEY` | yes | `triggeredRuleSetKey` of the transactions |
| `COMPLEAD_TRANSACTION_SOURCE` | yes | Your organization's `source` id |
| `COMPLEAD_TRANSACTION_CHANNEL` | yes | Your organization's `channel` id |
| `COMPLEAD_API_BASE_URL` | no | Default `https://api.complead.ai`; for the sandbox, the API host complead support sends you with your sandbox API user |
| `COMPLEAD_SIGNALS_BASE_URL` | no | Default `https://signals.complead.ai`, EU `https://signals-eu.complead.ai`, sandbox `https://sandbox-signals.complead.ai` |

### Bank settings

| Variable | Required | Meaning |
|---|---|---|
| `PORT` | no | Port of the bank API, default `5000` |
| `BANK_ALLOWED_ORIGIN` | no | Origin allowed by CORS, default `http://localhost:5173` |

## The bank API

| Method and path | Request | Answer |
|---|---|---|
| `POST /customers` | `{ fullName, username, password, birthDate?, nationality? }`, header `X-Session-Id` | `201 { customerNumber, status, screeningReference, riskLevelId }`; `409 username_taken`; `422` with complead's error code; `503 complead_unavailable` |
| `POST /login` | `{ username, password }`, header `X-Session-Id` | `200 { token, customerNumber }`; `401 invalid_credentials` |
| `POST /logout` | headers `Authorization: Bearer <token>`, `X-Session-Id` | `204`; `401` |
| `POST /transfers` | `{ toIban, toName, amount, currency }`, headers `Authorization: Bearer <token>`, `X-Session-Id` | `200 { transferId, status, triggeredAlarm, totalScore }`; `401`; `422`; `503` |

`status` of a customer is `in_review` when the name screening reports any match, otherwise `active`. `status` of a
transfer is `approved`, `in_review`, `held` or `blocked`, mapped from the decision complead returns (Approve, Review,
Hold, Block).

## Where each flow lives

| Flow | File | SDK calls |
|---|---|---|
| Onboarding | [`src/onboarding.ts`](src/onboarding.ts) | `ScanApi.scanName`, `CustomerApi.create`, `CustomerApi.get` |
| Transfers | [`src/transfers.ts`](src/transfers.ts) | `TransactionApi.create`, `TransactionApi.get` |
| Signals events | [`src/signalsEvents.ts`](src/signalsEvents.ts) | `SignalsApi.sendServerEvent` |
| HTTP routes and error mapping | [`src/app.ts`](src/app.ts) | |
| SDK setup | [`src/server.ts`](src/server.ts) | `Configuration` of each package |

## What the examples show on purpose

- **No blind retry of a call that creates a record or spends credits.** After a timeout or network error
  (`FetchError`) of `Transaction_Create`, the backend reads the transaction with `Transaction_Get` by the transfer
  id. Found, it uses that result; `404` or `TXN1009`, it sends the transaction once more. `Customer_Create` follows
  the same rule with `Customer_Get`. A name screening is never repeated automatically.
- **Business errors are read, not retried.** A `400` arrives as a `ResponseError`; the backend returns complead's
  `errorCode` and message with status `422`.
- **A Signals failure never blocks the bank.** The request waits for the event (so `login_success` binds the session
  first) for at most 2 seconds; a failure or a timeout is logged and the login or transfer goes on. A request without
  `X-Session-Id` (the client SDK has not started yet) still works; only its Signals event is skipped.
- **`login_failed` carries `customerGuid` only for a known username**, because the API refuses a customer that does
  not exist.
- **`endUserIp` is the customer's address.** The backend sends `request.ip` (an IPv4-mapped IPv6 address such as
  `::ffff:203.0.113.7` is turned into `203.0.113.7`). Behind a proxy or load balancer, set Express's
  [`trust proxy`](https://expressjs.com/en/guide/behind-proxies.html) so `request.ip` is the customer's address and not
  the proxy's.
- The Signals package answers errors as `{ "error": "<code>" }`, not the usual envelope.

## Documentation

- [SDKs](https://docs.complead.ai/sdks/)
- [Create a customer](https://docs.complead.ai/create-a-customer/)
- [Check a transaction](https://docs.complead.ai/check-a-transaction/)
- [Signals backend](https://docs.complead.ai/signals-backend/)

## Other examples

- [complead-dotnet-examples](https://github.com/compleadai/complead-dotnet-examples)
- [complead-node-examples](https://github.com/compleadai/complead-node-examples)
- [complead-java-examples](https://github.com/compleadai/complead-java-examples)
- [complead-python-examples](https://github.com/compleadai/complead-python-examples)
- [complead-signals-web-examples](https://github.com/compleadai/complead-signals-web-examples)
- [complead-signals-android-examples](https://github.com/compleadai/complead-signals-android-examples)

## License

Apache-2.0, see [LICENSE](LICENSE).
