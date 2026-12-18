import type { SignalsApi } from "@compleadai/signals";
import { randomUUID } from "node:crypto";
import type { Customer } from "./bankStore.js";

export interface ClientInfo {
  ip: string | undefined;
  userAgent: string | undefined;
}

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms).unref());
}

export class SignalsEvents {
  constructor(
    private readonly signalsApi: Pick<SignalsApi, "sendServerEvent">,
    private readonly log: (message: string) => void = console.warn,
    private readonly timeoutMs = 2000
  ) {}

  // The request waits for the event so login_success binds the session first, but at most timeoutMs.
  // A Signals failure never changes the bank's answer: it is logged and the request goes on.
  async send(type: string, sessionId: string | undefined, customer: Customer | undefined, client: ClientInfo): Promise<void> {
    if (!sessionId) {
      this.log(`Signals event ${type} skipped: no X-Session-Id header`);
      return;
    }
    try {
      const sending = this.signalsApi.sendServerEvent({
        serverEventRequest: {
          eventId: randomUUID(),
          sessionId,
          type,
          ts: new Date(),
          customerGuid: type === "logout" ? undefined : customer?.customerGuid,
          customerNumber: customer?.customerNumber,
          endUserIp: client.ip,
          userAgent: client.userAgent
        }
      }, { signal: AbortSignal.timeout(this.timeoutMs) });
      await Promise.race([sending, timeout(this.timeoutMs)]);
    } catch (error) {
      this.log(`Signals event ${type} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
