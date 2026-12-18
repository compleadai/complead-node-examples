import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { Onboarding } from "../src/onboarding.js";
import { SignalsEvents } from "../src/signalsEvents.js";
import { Transfers } from "../src/transfers.js";
import { aCustomer, aStoreWith, aTransfer, fakeTransactionApi, settings } from "./support.js";

const servers: { close(): void }[] = [];

afterEach(() => {
  servers.splice(0).forEach((server) => server.close());
});

function startBank(sendServerEvent = vi.fn().mockResolvedValue(undefined), timeoutMs = 2000) {
  const store = aStoreWith(aCustomer());
  const transactionApi = fakeTransactionApi();
  transactionApi.create.mockResolvedValue({ result: { decision: "Approve", totalScore: 1 } });
  const app = createApp({
    allowedOrigin: "http://localhost:5173",
    store,
    onboarding: new Onboarding(store, {} as never, {} as never),
    transfers: new Transfers(store, transactionApi as never, settings),
    signalsEvents: new SignalsEvents({ sendServerEvent }, () => undefined, timeoutMs)
  });
  const server = app.listen(0);
  servers.push(server);
  const baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    fetch(baseUrl + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { post, sendServerEvent };
}

const plainIp = /^(127\.0\.0\.1|::1)$/;
const credentials = { username: "jane", password: "correct horse" };

describe("Bank API", () => {
  it("a request without a session id sends no Signals event and still succeeds", async () => {
    const { post, sendServerEvent } = startBank();

    const login = await post("/login", credentials);
    const { token } = await login.json();
    const transfer = await post("/transfers", aTransfer, { Authorization: `Bearer ${token}` });

    expect(login.status).toBe(200);
    expect(transfer.status).toBe(200);
    expect(sendServerEvent).not.toHaveBeenCalled();
  });

  it("a failing Signals call does not fail the login", async () => {
    const { post, sendServerEvent } = startBank(vi.fn().mockRejectedValue(new Error("signals down")));

    const login = await post("/login", credentials, { "X-Session-Id": "session-1" });

    expect(sendServerEvent).toHaveBeenCalledTimes(1);
    expect(login.status).toBe(200);
  });

  it("a Signals call that never answers does not hold the login beyond the timeout", async () => {
    const { post, sendServerEvent } = startBank(vi.fn().mockReturnValue(new Promise(() => undefined)), 100);

    const started = Date.now();
    const login = await post("/login", credentials, { "X-Session-Id": "session-1" });

    expect(login.status).toBe(200);
    expect(sendServerEvent).toHaveBeenCalledTimes(1);
    expect(Date.now() - started).toBeLessThan(1500);
  });

  it("a successful login sends login_success with the customer", async () => {
    const { post, sendServerEvent } = startBank();

    await post("/login", credentials, { "X-Session-Id": "session-1", "User-Agent": "test-agent" });

    expect(sendServerEvent.mock.calls[0]![0].serverEventRequest).toMatchObject({
      type: "login_success",
      sessionId: "session-1",
      customerGuid: "11111111-1111-1111-1111-111111111111",
      customerNumber: "CUST-000001",
      userAgent: "test-agent"
    });
    expect(sendServerEvent.mock.calls[0]![0].serverEventRequest.endUserIp).toMatch(plainIp);
  });

  it("an unknown username sends login_failed without a customer guid", async () => {
    const { post, sendServerEvent } = startBank();

    const login = await post("/login", { username: "nobody", password: "x" }, { "X-Session-Id": "session-1" });

    expect(login.status).toBe(401);
    const event = sendServerEvent.mock.calls[0]![0].serverEventRequest;
    expect(event.type).toBe("login_failed");
    expect(event.endUserIp).toMatch(plainIp);
    expect(event.customerGuid).toBeUndefined();
    expect(event.customerNumber).toBeUndefined();
  });

  it("a wrong password for a known username sends login_failed with the customer guid", async () => {
    const { post, sendServerEvent } = startBank();

    const login = await post("/login", { username: "jane", password: "wrong" }, { "X-Session-Id": "session-1" });

    expect(login.status).toBe(401);
    expect(sendServerEvent.mock.calls[0]![0].serverEventRequest).toMatchObject({
      type: "login_failed",
      customerGuid: "11111111-1111-1111-1111-111111111111"
    });
  });

  it("a transfer without a valid token is refused", async () => {
    const { post } = startBank();

    const transfer = await post("/transfers", aTransfer);

    expect(transfer.status).toBe(401);
  });
});
