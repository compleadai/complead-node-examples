import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

export interface Customer {
  customerNumber: string;
  customerGuid: string;
  fullName: string;
  username: string;
  status: "active" | "in_review";
  riskLevelId: number | undefined;
  passwordHash: string;
}

export interface Transfer {
  transferId: string;
  customerNumber: string;
  toIban: string;
  toName: string;
  amount: number;
  currency: string;
  status: string;
}

// Stand-in for the bank's own authentication: a salted scrypt hash kept in memory.
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function passwordMatches(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":") as [string, string];
  const candidate = scryptSync(password, Buffer.from(salt, "hex"), 32);
  return timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}

export class BankStore {
  private readonly customers = new Map<string, Customer>();
  private readonly sessions = new Map<string, string>();
  private readonly transfers = new Map<string, Transfer>();

  newCustomerNumber(): string {
    let number: string;
    do {
      number = `CUST-${randomInt(0, 1_000_000).toString().padStart(6, "0")}`;
    } while (this.customers.has(number));
    return number;
  }

  newTransferId(): string {
    return `TRF-${randomUUID()}`;
  }

  addCustomer(customer: Customer): void {
    this.customers.set(customer.customerNumber, customer);
  }

  findByUsername(username: string): Customer | undefined {
    return [...this.customers.values()].find((customer) => customer.username === username);
  }

  checkPassword(customer: Customer, password: string): boolean {
    return passwordMatches(password, customer.passwordHash);
  }

  startSession(customer: Customer): string {
    const token = randomBytes(32).toString("hex");
    this.sessions.set(token, customer.customerNumber);
    return token;
  }

  findBySession(token: string): Customer | undefined {
    const customerNumber = this.sessions.get(token);
    return customerNumber === undefined ? undefined : this.customers.get(customerNumber);
  }

  endSession(token: string): void {
    this.sessions.delete(token);
  }

  addTransfer(transfer: Transfer): void {
    this.transfers.set(transfer.transferId, transfer);
  }
}
