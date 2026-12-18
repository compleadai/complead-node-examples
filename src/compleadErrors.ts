// Every @compleadai package ships its own copy of ResponseError and FetchError, so the
// classes are matched by name instead of instanceof.

export interface CompleadError {
  status: number;
  errorCode?: string;
  errorMessage?: string;
}

export function isNetworkError(error: unknown): boolean {
  return error instanceof Error && error.name === "FetchError";
}

export async function readCompleadError(error: unknown): Promise<CompleadError | undefined> {
  if (!(error instanceof Error) || error.name !== "ResponseError") {
    return undefined;
  }
  const response = (error as Error & { response: Response }).response;
  const body = (await response.clone().json().catch(() => ({}))) as { errorCode?: string; errorMessage?: string };
  return { status: response.status, errorCode: body.errorCode, errorMessage: body.errorMessage };
}
