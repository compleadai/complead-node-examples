import { describe, expect, it } from "vitest";
import { Transfers } from "../src/transfers.js";
import { aCustomer, aStoreWith, aTransfer, fakeTransactionApi, networkError, responseError, settings } from "./support.js";

function createTransfers() {
  const transactionApi = fakeTransactionApi();
  const transfers = new Transfers(aStoreWith(aCustomer()), transactionApi as never, settings);
  return { transactionApi, transfers };
}

describe("Transfers", () => {
  it.each([
    ["Approve", "approved"],
    ["Review", "in_review"],
    ["Hold", "held"],
    ["Block", "blocked"]
  ])("a %s decision marks the transfer %s", async (decision, status) => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockResolvedValue({ result: { decision, triggeredAlarm: "Alarm", totalScore: 42 } });

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    expect(result).toMatchObject({ ok: true, status, triggeredAlarm: "Alarm", totalScore: 42 });
  });

  it("sends the transfer as an outgoing transaction with the session and the customer", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockResolvedValue({ result: { decision: "Approve" } });

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    const sent = transactionApi.create.mock.calls[0]![0].tMExecuteTransactionApiModel;
    expect(sent).toMatchObject({
      transactionID: result.ok && result.transferId,
      sessionId: "session-1",
      originatorNumber: "CUST-000001",
      originatorCustomerGuid: "11111111-1111-1111-1111-111111111111",
      beneficiaryIBAN: aTransfer.toIban,
      triggeredRuleSetKey: "rule-set"
    });
  });

  it("a timeout after the transaction was stored does not send it again", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockRejectedValue(networkError());
    transactionApi.get.mockResolvedValue({ result: { firstDecision: "Hold", lastDecision: "Approve", triggeredAlarm: "Alarm", totalScore: 80 } });

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    expect(transactionApi.create).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, status: "held", totalScore: 80 });
  });

  it("a timeout before the transaction was stored sends it once more", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ result: { decision: "Approve" } });
    transactionApi.get.mockRejectedValue(responseError(404));

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    expect(transactionApi.create).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ ok: true, status: "approved" });
  });

  it("a rejected transaction returns the complead error code and is not retried", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockRejectedValue(responseError(400, { errorCode: "TXN1001", errorMessage: "Unknown rule set" }));

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    expect(result).toMatchObject({ ok: false, status: 422, error: "TXN1001" });
    expect(transactionApi.create).toHaveBeenCalledTimes(1);
    expect(transactionApi.get).not.toHaveBeenCalled();
  });

  it("an unknown currency is refused without calling complead", async () => {
    const { transactionApi, transfers } = createTransfers();

    const result = await transfers.send(aCustomer(), { ...aTransfer, currency: "ZZZ" }, "session-1");

    expect(result).toMatchObject({ ok: false, status: 422, error: "invalid_currency" });
    expect(transactionApi.create).not.toHaveBeenCalled();
  });

  it("a lowercase currency is accepted", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockResolvedValue({ result: { decision: "Approve" } });

    const result = await transfers.send(aCustomer(), { ...aTransfer, currency: "eur" }, "session-1");

    expect(result).toMatchObject({ ok: true, status: "approved", totalScore: null });
  });

  it("the error code of a read-back rejection is kept", async () => {
    const { transactionApi, transfers } = createTransfers();
    transactionApi.create.mockRejectedValue(networkError());
    transactionApi.get.mockRejectedValue(responseError(400, { errorCode: "TXN1002", errorMessage: "Bad id" }));

    const result = await transfers.send(aCustomer(), aTransfer, "session-1");

    expect(result).toMatchObject({ ok: false, status: 422, error: "TXN1002" });
  });
});
