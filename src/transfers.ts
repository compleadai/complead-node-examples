import { TMCurrencyCodeEnum, TMTransactionDirectionEnum, type TransactionApi } from "@compleadai/transaction-fraud-monitoring";
import type { BankStore, Customer } from "./bankStore.js";
import { isNetworkError, readCompleadError } from "./compleadErrors.js";
import type { Settings } from "./settings.js";

export interface NewTransfer {
  toIban: string;
  toName: string;
  amount: number;
  currency: string;
}

export type TransferResult =
  | { ok: true; transferId: string; status: string; triggeredAlarm: string | null; totalScore: number | null }
  | { ok: false; status: number; error: string; message?: string };

const statusByDecision: Record<string, string> = {
  Approve: "approved",
  Review: "in_review",
  Hold: "held",
  Block: "blocked"
};

interface Decided {
  decision: string | null | undefined;
  triggeredAlarm: string | null | undefined;
  totalScore: number | undefined;
}

export class Transfers {
  constructor(
    private readonly store: BankStore,
    private readonly transactionApi: Pick<TransactionApi, "create" | "get">,
    private readonly settings: Pick<Settings, "ruleSetKey" | "transactionSource" | "transactionChannel">
  ) {}

  async send(customer: Customer, request: NewTransfer, sessionId: string | undefined): Promise<TransferResult> {
    const currencyName = Object.keys(TMCurrencyCodeEnum).find((name) => name === request.currency.toUpperCase());
    if (currencyName === undefined) {
      return { ok: false, status: 422, error: "invalid_currency", message: `Unknown currency ${request.currency}` };
    }
    const transferId = this.store.newTransferId();
    try {
      const decided = await this.createTransaction(customer, request, TMCurrencyCodeEnum[currencyName as keyof typeof TMCurrencyCodeEnum], transferId, sessionId);
      const status = statusByDecision[decided.decision ?? ""] ?? "in_review";
      this.store.addTransfer({ transferId, customerNumber: customer.customerNumber, ...request, status });
      return { ok: true, transferId, status, triggeredAlarm: decided.triggeredAlarm ?? null, totalScore: decided.totalScore ?? null };
    } catch (error) {
      const compleadError = await readCompleadError(error);
      if (compleadError?.status === 400) {
        return { ok: false, status: 422, error: compleadError.errorCode ?? "rejected", message: compleadError.errorMessage };
      }
      return { ok: false, status: 503, error: "complead_unavailable" };
    }
  }

  // A timeout may hit after complead stored the transaction: read it by the transfer id before sending it again.
  private async createTransaction(customer: Customer, request: NewTransfer, currency: TMCurrencyCodeEnum, transferId: string, sessionId: string | undefined): Promise<Decided> {
    const tMExecuteTransactionApiModel = {
      transactionID: transferId,
      transactionDate: new Date(),
      amount: request.amount,
      amountCurrencyCode: currency,
      originatorAccountCurrencyCode: currency,
      beneficiaryAccountCurrencyCode: currency,
      originatorNumber: customer.customerNumber,
      originatorCustomerGuid: customer.customerGuid,
      originator: customer.fullName,
      beneficiary: request.toName,
      beneficiaryIBAN: request.toIban,
      direction: TMTransactionDirectionEnum.Outbound,
      source: this.settings.transactionSource,
      channel: this.settings.transactionChannel,
      triggeredRuleSetKey: this.settings.ruleSetKey,
      sessionId
    };
    try {
      const created = (await this.transactionApi.create({ tMExecuteTransactionApiModel })).result!;
      return { decision: created.decision, triggeredAlarm: created.triggeredAlarm, totalScore: created.totalScore };
    } catch (error) {
      if (!isNetworkError(error)) {
        throw error;
      }
    }
    try {
      const stored = (await this.transactionApi.get({ transactionId: transferId })).result!;
      return { decision: stored.firstDecision, triggeredAlarm: stored.triggeredAlarm, totalScore: stored.totalScore };
    } catch (error) {
      const compleadError = await readCompleadError(error);
      if (compleadError?.status !== 404 && compleadError?.errorCode !== "TXN1009") {
        throw error;
      }
    }
    const created = (await this.transactionApi.create({ tMExecuteTransactionApiModel })).result!;
    return { decision: created.decision, triggeredAlarm: created.triggeredAlarm, totalScore: created.totalScore };
  }
}
