import { FetchError as ScanFetchError, ResponseError as ScanResponseError } from "@compleadai/name-screening";
import { vi } from "vitest";
import { BankStore, hashPassword, type Customer } from "../src/bankStore.js";

export const settings = { ruleSetKey: "rule-set", transactionSource: 1, transactionChannel: 2 };

export function responseError(status: number, body: object = {}) {
  return new ScanResponseError(new Response(JSON.stringify(body), { status }));
}

export function networkError() {
  return new ScanFetchError(new Error("timeout"));
}

export function aCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    customerNumber: "CUST-000001",
    customerGuid: "11111111-1111-1111-1111-111111111111",
    fullName: "Jane Example",
    username: "jane",
    status: "active",
    riskLevelId: 1,
    passwordHash: hashPassword("correct horse"),
    ...overrides
  };
}

export function aStoreWith(customer: Customer) {
  const store = new BankStore();
  store.addCustomer(customer);
  return store;
}

export function fakeTransactionApi() {
  return { create: vi.fn(), get: vi.fn() };
}

export const aTransfer = { toIban: "XX00 0000 0000 0000", toName: "John Example", amount: 125.5, currency: "EUR" };
