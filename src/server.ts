import { Configuration as CustomerConfiguration, CustomerApi } from "@compleadai/customer-risk-assessment";
import { Configuration as ScanConfiguration, ScanApi } from "@compleadai/name-screening";
import { Configuration as SignalsConfiguration, SignalsApi } from "@compleadai/signals";
import { Configuration as TransactionConfiguration, TransactionApi } from "@compleadai/transaction-fraud-monitoring";
import { createApp } from "./app.js";
import { BankStore } from "./bankStore.js";
import { Onboarding } from "./onboarding.js";
import { loadSettings } from "./settings.js";
import { SignalsEvents } from "./signalsEvents.js";
import { Transfers } from "./transfers.js";

const settings = loadSettings();

// Each package has its own Configuration class; the OAuth token is shared between them.
const credentials = {
  clientId: settings.clientId,
  clientSecret: settings.clientSecret,
  tokenUrl: `${settings.apiBaseUrl}/oauth/token`
};
const apiConfiguration = { basePath: settings.apiBaseUrl, ...credentials };

const store = new BankStore();
const app = createApp({
  allowedOrigin: settings.allowedOrigin,
  store,
  onboarding: new Onboarding(store, new ScanApi(new ScanConfiguration(apiConfiguration)), new CustomerApi(new CustomerConfiguration(apiConfiguration))),
  transfers: new Transfers(store, new TransactionApi(new TransactionConfiguration(apiConfiguration)), settings),
  signalsEvents: new SignalsEvents(new SignalsApi(new SignalsConfiguration({ basePath: settings.signalsBaseUrl, ...credentials })))
});

app.listen(settings.port, () => {
  console.log(`Bank API listening on port ${settings.port}`);
});
