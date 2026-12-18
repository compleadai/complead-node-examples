import { NameSearchTypeEnum, type ScanApi } from "@compleadai/name-screening";
import { CustomerTypeEnum, type CustomerApi } from "@compleadai/customer-risk-assessment";
import { type BankStore, type Customer, hashPassword } from "./bankStore.js";
import { isNetworkError, readCompleadError } from "./compleadErrors.js";

export interface NewCustomer {
  fullName: string;
  username: string;
  password: string;
  birthDate?: string;
  nationality?: string;
}

export type OnboardingResult =
  | { ok: true; customer: Customer; screeningReference: string | undefined }
  | { ok: false; status: number; error: string; message?: string };

export class Onboarding {
  constructor(
    private readonly store: BankStore,
    private readonly scanApi: Pick<ScanApi, "scanName">,
    private readonly customerApi: Pick<CustomerApi, "create" | "get">
  ) {}

  async register(request: NewCustomer): Promise<OnboardingResult> {
    if (this.store.findByUsername(request.username)) {
      return { ok: false, status: 409, error: "username_taken" };
    }
    const customerNumber = this.store.newCustomerNumber();
    try {
      // The scan is never repeated automatically: it spends credits.
      const scan = await this.scanApi.scanName({
        name: request.fullName,
        searchType: NameSearchTypeEnum.Individual,
        outReferenceNumber: customerNumber,
        birthYear: request.birthDate?.slice(0, 4)
      });
      const registered = await this.createCustomer(request, customerNumber);
      const customer: Customer = {
        customerNumber,
        customerGuid: registered.customerGuid!,
        fullName: request.fullName,
        username: request.username,
        status: (scan.result?.totalProfileCount ?? 0) > 0 ? "in_review" : "active",
        riskLevelId: registered.riskLevelId,
        passwordHash: hashPassword(request.password)
      };
      this.store.addCustomer(customer);
      return { ok: true, customer, screeningReference: scan.result?.referenceNumber ?? undefined };
    } catch (error) {
      return this.toFailure(error);
    }
  }

  // After a timeout the customer may already exist in complead: read it before creating again.
  private async createCustomer(request: NewCustomer, customerNumber: string) {
    const customerRequest = {
      customerNumber,
      customerName: request.fullName,
      customerTypeId: CustomerTypeEnum.Individual,
      nationalityIsoCode: request.nationality,
      customerBirthDate: request.birthDate ? new Date(request.birthDate) : undefined
    };
    try {
      return (await this.customerApi.create({ customerRequest })).result!;
    } catch (error) {
      if (!isNetworkError(error)) {
        throw error;
      }
    }
    try {
      return (await this.customerApi.get({ customerNumber })).result!;
    } catch (error) {
      if ((await readCompleadError(error))?.status !== 404) {
        throw error;
      }
    }
    return (await this.customerApi.create({ customerRequest })).result!;
  }

  private async toFailure(error: unknown): Promise<OnboardingResult> {
    const compleadError = await readCompleadError(error);
    if (compleadError?.status === 400) {
      return { ok: false, status: 422, error: compleadError.errorCode ?? "rejected", message: compleadError.errorMessage };
    }
    return { ok: false, status: 503, error: "complead_unavailable" };
  }
}
