import cors from "cors";
import express, { type Request } from "express";
import type { BankStore, Customer } from "./bankStore.js";
import type { Onboarding } from "./onboarding.js";
import type { SignalsEvents } from "./signalsEvents.js";
import type { Transfers } from "./transfers.js";

export interface AppDependencies {
  allowedOrigin: string;
  store: BankStore;
  onboarding: Onboarding;
  transfers: Transfers;
  signalsEvents: SignalsEvents;
}

function sessionIdOf(request: Request): string | undefined {
  return request.header("X-Session-Id");
}

function clientOf(request: Request) {
  // Signals accepts only a plain IP address, not the IPv4-mapped IPv6 form Node reports.
  return { ip: request.ip?.replace(/^::ffff:/, ""), userAgent: request.header("User-Agent") };
}

function tokenOf(request: Request): string | undefined {
  const header = request.header("Authorization");
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
}

export function createApp({ allowedOrigin, store, onboarding, transfers, signalsEvents }: AppDependencies) {
  const app = express();
  app.use(cors({ origin: allowedOrigin, methods: ["GET", "POST"], allowedHeaders: ["Content-Type", "Authorization", "X-Session-Id"] }));
  app.use(express.json());

  function authenticate(request: Request): Customer | undefined {
    const token = tokenOf(request);
    return token === undefined ? undefined : store.findBySession(token);
  }

  app.post("/customers", async (request, response) => {
    const result = await onboarding.register(request.body);
    if (!result.ok) {
      response.status(result.status).json({ error: result.error, message: result.message });
      return;
    }
    await signalsEvents.send("account_created", sessionIdOf(request), result.customer, clientOf(request));
    response.status(201).json({
      customerNumber: result.customer.customerNumber,
      status: result.customer.status,
      screeningReference: result.screeningReference,
      riskLevelId: result.customer.riskLevelId
    });
  });

  app.post("/login", async (request, response) => {
    const { username, password } = request.body;
    const customer = store.findByUsername(username);
    if (!customer || !store.checkPassword(customer, password)) {
      await signalsEvents.send("login_failed", sessionIdOf(request), customer, clientOf(request));
      response.status(401).json({ error: "invalid_credentials" });
      return;
    }
    await signalsEvents.send("login_success", sessionIdOf(request), customer, clientOf(request));
    response.json({ token: store.startSession(customer), customerNumber: customer.customerNumber });
  });

  app.post("/logout", async (request, response) => {
    const customer = authenticate(request);
    if (!customer) {
      response.status(401).json({ error: "unauthorized" });
      return;
    }
    store.endSession(tokenOf(request)!);
    await signalsEvents.send("logout", sessionIdOf(request), customer, clientOf(request));
    response.status(204).end();
  });

  app.post("/transfers", async (request, response) => {
    const customer = authenticate(request);
    if (!customer) {
      response.status(401).json({ error: "unauthorized" });
      return;
    }
    const result = await transfers.send(customer, request.body, sessionIdOf(request));
    if (!result.ok) {
      response.status(result.status).json({ error: result.error, message: result.message });
      return;
    }
    response.json({ transferId: result.transferId, status: result.status, triggeredAlarm: result.triggeredAlarm, totalScore: result.totalScore });
  });

  return app;
}
