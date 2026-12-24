import { afterEach, describe, expect, it, vi } from "vitest";
import { brandParts } from "@/components/brand";
import {
  allowedDomain,
  appName,
  appTagline,
  brandColors,
  cricketScoreName,
  isAllowedEmail,
  locale,
  logoUrl,
} from "./config";
import { parseRegistrations } from "./import/registrations";
import { AddScorerInput, isAllowedAddress } from "./people";
import { timeZone } from "./zone";

const CLEAR = [
  "APP_NAME",
  "APP_TAGLINE",
  "APP_LOGO_URL",
  "APP_BRAND_COLOR",
  "APP_BRAND_COLOR_DARK",
  "APP_BRAND_COLOR_TINT",
  "APP_TIME_ZONE",
  "APP_LOCALE",
  "ALLOWED_EMAIL_DOMAIN",
  "CRICKET_SCORE_NAME",
];

afterEach(() => vi.unstubAllEnvs());

describe("settings with nothing set (a fresh installation)", () => {
  it("uses neutral defaults", () => {
    for (const name of CLEAR) vi.stubEnv(name, "");
    expect(appName()).toBe("Tournaments");
    expect(appTagline()).toBe("Follow live scores, see your matches.");
    expect(logoUrl()).toBeNull();
    expect(brandColors()).toEqual({ brand: "#2b59c3", dark: "#21479f", tint: "#ecf1fb" });
    expect(timeZone()).toBe("Asia/Kolkata");
    expect(locale()).toBe("en-IN");
    expect(allowedDomain()).toBe("");
    expect(cricketScoreName()).toBe("Score");
  });

  it("lets any email address sign in when no domain is set", () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "");
    for (const email of ["ana@gmail.com", "Raj@Club.org", " lee@school.edu "]) {
      expect(isAllowedEmail(email)).toBe(true);
      expect(isAllowedAddress(email)).toBe(true);
    }
    for (const email of ["", "   ", null, undefined, "not-an-email"]) {
      expect(isAllowedEmail(email)).toBe(false);
    }
  });

  it("flags nobody in an imported form when no domain is set", () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "");
    const csv =
      "Timestamp,Full Name,Email,Games\n" +
      "2026/11/30 10:15:30 AM GMT+5:30,Ana Ruiz,ana@gmail.com,TT singles\n";
    const { issues } = parseRegistrations(csv, allowedDomain());
    expect(issues.filter((i) => i.kind === "OUTSIDE_DOMAIN")).toEqual([]);
  });
});

describe("settings an installation sets", () => {
  it("reads name, tagline, logo, colours, zone and language", () => {
    vi.stubEnv("APP_NAME", "Spring Club Tournaments");
    vi.stubEnv("APP_TAGLINE", "Club games, live.");
    vi.stubEnv("APP_LOGO_URL", "/brand/logo.png");
    vi.stubEnv("APP_BRAND_COLOR", "#0a7d4f");
    vi.stubEnv("APP_BRAND_COLOR_DARK", "#075c3a");
    vi.stubEnv("APP_BRAND_COLOR_TINT", "#e7f5ef");
    vi.stubEnv("APP_TIME_ZONE", "Europe/London");
    vi.stubEnv("APP_LOCALE", "en-GB");
    vi.stubEnv("CRICKET_SCORE_NAME", "Club Rating");
    expect(appName()).toBe("Spring Club Tournaments");
    expect(appTagline()).toBe("Club games, live.");
    expect(logoUrl()).toBe("/brand/logo.png");
    expect(brandColors()).toEqual({ brand: "#0a7d4f", dark: "#075c3a", tint: "#e7f5ef" });
    expect(timeZone()).toBe("Europe/London");
    expect(locale()).toBe("en-GB");
    expect(cricketScoreName()).toBe("Club Rating");
  });

  it("ignores a colour or time zone it can't use", () => {
    vi.stubEnv("APP_BRAND_COLOR", "blue; background:url(x)");
    vi.stubEnv("APP_TIME_ZONE", "Mars/Olympus");
    expect(brandColors().brand).toBe("#2b59c3");
    expect(timeZone()).toBe("Asia/Kolkata");
  });

  it("limits sign-in to the domain when one is set", () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "@Club.org");
    expect(allowedDomain()).toBe("club.org");
    expect(isAllowedEmail("raj@club.org")).toBe(true);
    expect(isAllowedEmail("RAJ@CLUB.ORG")).toBe(true);
    expect(isAllowedEmail("raj@gmail.com")).toBe(false);
    expect(isAllowedEmail("raj@notclub.org")).toBe(false);
    expect(isAllowedAddress("raj@gmail.com")).toBe(false);
  });

  it("names the domain in what it tells people", () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "club.org");
    const refused = AddScorerInput.safeParse({ name: "Raj", email: "raj@gmail.com" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0]?.message).toBe(
      "Use their club.org email, so they can sign in.",
    );
    const csv =
      "Timestamp,Full Name,Email,Games\n2026/11/30 10:15:30 AM GMT+5:30,Ana Ruiz,ana@gmail.com,TT singles\n";
    const [issue] = parseRegistrations(csv, allowedDomain()).issues;
    expect(issue?.detail).toBe("ana@gmail.com isn't on club.org, so they can't sign in");
  });

  it("flags form rows outside the domain when one is set", () => {
    vi.stubEnv("ALLOWED_EMAIL_DOMAIN", "club.org");
    const csv =
      "Timestamp,Full Name,Email,Games\n" +
      "2026/11/30 10:15:30 AM GMT+5:30,Ana Ruiz,ana@gmail.com,TT singles\n" +
      "2026/11/30 10:16:30 AM GMT+5:30,Raj Iyer,raj@club.org,TT singles\n";
    const { issues } = parseRegistrations(csv, allowedDomain());
    expect(issues.filter((i) => i.kind === "OUTSIDE_DOMAIN").map((i) => i.email)).toEqual([
      "ana@gmail.com",
    ]);
  });
});

describe("the product name in the header", () => {
  it("sets every word but the last in bold", () => {
    expect(brandParts("Tournaments")).toEqual({ bold: "", rest: "Tournaments" });
    expect(brandParts("Spring Club Tournaments")).toEqual({
      bold: "Spring Club",
      rest: "Tournaments",
    });
    expect(brandParts("  Club   Games ")).toEqual({ bold: "Club", rest: "Games" });
  });
});
