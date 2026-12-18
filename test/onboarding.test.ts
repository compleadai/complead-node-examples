import { describe, expect, it, vi } from "vitest";
import { BankStore } from "../src/bankStore.js";
import { Onboarding } from "../src/onboarding.js";
import { networkError, responseError } from "./support.js";

const newCustomer = { fullName: "Jane Example", username: "jane", password: "correct horse" };

function createOnboarding(totalProfileCount: number) {
  const scanApi = { scanName: vi.fn().mockResolvedValue({ result: { totalProfileCount, referenceNumber: "SCAN-1" } }) };
  const customerApi = {
    create: vi.fn().mockResolvedValue({ result: { customerGuid: "11111111-1111-1111-1111-111111111111", riskLevelId: 2 } }),
    get: vi.fn()
  };
  const store = new BankStore();
  return { scanApi, customerApi, store, onboarding: new Onboarding(store, scanApi as never, customerApi as never) };
}

describe("Onboarding", () => {
  it("a screening match registers the customer in review", async () => {
    const { onboarding, scanApi } = createOnboarding(3);

    const result = await onboarding.register(newCustomer);

    expect(result).toMatchObject({ ok: true, customer: { status: "in_review" }, screeningReference: "SCAN-1" });
    expect(scanApi.scanName.mock.calls[0]![0].outReferenceNumber).toMatch(/^CUST-\d{6}$/);
  });

  it("no screening match registers the customer as active", async () => {
    const { onboarding } = createOnboarding(0);

    const result = await onboarding.register(newCustomer);

    expect(result).toMatchObject({ ok: true, customer: { status: "active", riskLevelId: 2 } });
  });

  it("a timeout after the customer was stored reads it instead of creating it again", async () => {
    const { onboarding, customerApi } = createOnboarding(0);
    customerApi.create.mockRejectedValue(networkError());
    customerApi.get.mockResolvedValue({ result: { customerGuid: "22222222-2222-2222-2222-222222222222", riskLevelId: 1 } });

    const result = await onboarding.register(newCustomer);

    expect(customerApi.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, customer: { customerGuid: "22222222-2222-2222-2222-222222222222" } });
  });

  it("a taken username is refused before anything is sent to complead", async () => {
    const { onboarding, scanApi } = createOnboarding(0);
    await onboarding.register(newCustomer);
    scanApi.scanName.mockClear();

    const result = await onboarding.register(newCustomer);

    expect(result).toMatchObject({ ok: false, status: 409, error: "username_taken" });
    expect(scanApi.scanName).not.toHaveBeenCalled();
  });

  it("a rejected customer returns the complead error code", async () => {
    const { onboarding, customerApi } = createOnboarding(0);
    customerApi.create.mockRejectedValue(responseError(400, { errorCode: "CRA1001", errorMessage: "Invalid customer" }));

    const result = await onboarding.register(newCustomer);

    expect(result).toMatchObject({ ok: false, status: 422, error: "CRA1001" });
  });
});
