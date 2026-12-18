export interface Settings {
  clientId: string;
  clientSecret: string;
  ruleSetKey: string;
  transactionSource: number;
  transactionChannel: number;
  apiBaseUrl: string;
  signalsBaseUrl: string;
  port: number;
  allowedOrigin: string;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export function loadSettings(env: NodeJS.ProcessEnv = process.env): Settings {
  return {
    clientId: required(env, "COMPLEAD_CLIENT_ID"),
    clientSecret: required(env, "COMPLEAD_CLIENT_SECRET"),
    ruleSetKey: required(env, "COMPLEAD_RULE_SET_KEY"),
    transactionSource: Number(required(env, "COMPLEAD_TRANSACTION_SOURCE")),
    transactionChannel: Number(required(env, "COMPLEAD_TRANSACTION_CHANNEL")),
    apiBaseUrl: (env.COMPLEAD_API_BASE_URL || "https://api.complead.ai").replace(/\/+$/, ""),
    signalsBaseUrl: (env.COMPLEAD_SIGNALS_BASE_URL || "https://signals.complead.ai").replace(/\/+$/, ""),
    port: Number(env.PORT || 5000),
    allowedOrigin: env.BANK_ALLOWED_ORIGIN || "http://localhost:5173"
  };
}
