import { describe, expect, it } from "vitest";
import { loadSettings } from "../src/settings.js";

const required = {
  COMPLEAD_CLIENT_ID: "id",
  COMPLEAD_CLIENT_SECRET: "secret",
  COMPLEAD_RULE_SET_KEY: "rule-set",
  COMPLEAD_TRANSACTION_SOURCE: "1",
  COMPLEAD_TRANSACTION_CHANNEL: "2"
};

describe("loadSettings", () => {
  it("drops a trailing slash from both base URLs", () => {
    const settings = loadSettings({
      ...required,
      COMPLEAD_API_BASE_URL: "https://api.example.com/",
      COMPLEAD_SIGNALS_BASE_URL: "https://sandbox-signals.complead.ai//"
    });

    expect(settings.apiBaseUrl).toBe("https://api.example.com");
    expect(settings.signalsBaseUrl).toBe("https://sandbox-signals.complead.ai");
  });
});
