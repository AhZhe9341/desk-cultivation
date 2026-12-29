import { describe, expect, it } from "vitest";
import type { FetchLike } from "../../src/shared/update-checker";
import {
  checkForLatestRelease,
  compareSemver,
  GITHUB_RELEASES_PAGE_URL,
  isSafeReleaseUrl,
  parseSemver,
} from "../../src/shared/update-checker";

function makeFetch(status: number, body: unknown): FetchLike {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

describe("manual GitHub Releases update checker", () => {
  it("parses and compares SemVer versions accurately", () => {
    expect(parseSemver("v0.2.0")).toEqual({ major: 0, minor: 2, patch: 0, prerelease: null });
    expect(parseSemver("1.2.3-rc.1")).toEqual({ major: 1, minor: 2, patch: 3, prerelease: "rc.1" });
    expect(parseSemver("bad")).toBeNull();

    expect(compareSemver("0.2.0", "0.1.1")).toBe(1);
    expect(compareSemver("0.1.1", "0.2.0")).toBe(-1);
    expect(compareSemver("v0.2.0", "0.2.0")).toBe(0);
    expect(compareSemver("0.2.0", "0.2.0-beta.1")).toBe(1);
    expect(compareSemver("1.0.0", "0.9.9")).toBe(1);

    expect(
      isSafeReleaseUrl("https://github.com/AhZhe9341/desk-cultivation/releases/tag/v0.2.0"),
    ).toBe(true);
    expect(isSafeReleaseUrl("https://evil.example.com/download")).toBe(false);
  });

  it("reports update_available on newer stable release and sanitizes untrusted URLs", async () => {
    const newer = await checkForLatestRelease("0.1.1", {
      fetchImpl: makeFetch(200, {
        tag_name: "v0.2.0",
        name: "v0.2.0",
        draft: false,
        prerelease: false,
        html_url: "https://github.com/AhZhe9341/desk-cultivation/releases/tag/v0.2.0",
      }),
    });
    expect(newer).toEqual({
      status: "update_available",
      currentVersion: "0.1.1",
      latestVersion: "0.2.0",
      releaseUrl: "https://github.com/AhZhe9341/desk-cultivation/releases/tag/v0.2.0",
      releaseName: "v0.2.0",
    });

    const untrustedUrl = await checkForLatestRelease("0.1.1", {
      fetchImpl: makeFetch(200, {
        tag_name: "v0.3.0",
        html_url: "https://untrusted.example.com/bad",
      }),
    });
    expect(untrustedUrl.status).toBe("update_available");
    if (untrustedUrl.status === "update_available") {
      expect(untrustedUrl.releaseUrl).toBe(GITHUB_RELEASES_PAGE_URL);
    }
  });

  it("reports up_to_date for current version, drafts, prereleases, and 404", async () => {
    const current = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(200, { tag_name: "v0.2.0", draft: false, prerelease: false }),
    });
    expect(current).toEqual({
      status: "up_to_date",
      currentVersion: "0.2.0",
      latestVersion: "0.2.0",
    });

    const draft = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(200, { tag_name: "v0.3.0", draft: true }),
    });
    expect(draft.status).toBe("up_to_date");

    const pre = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(200, { tag_name: "v0.3.0-rc.1", prerelease: true }),
    });
    expect(pre.status).toBe("up_to_date");

    const notFound = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(404, { message: "Not Found" }),
    });
    expect(notFound.status).toBe("up_to_date");
  });

  it("handles rate limits, malformed responses, network failures, and timeouts gracefully", async () => {
    const rateLimited = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(403, {}),
    });
    expect(rateLimited.status).toBe("error");

    const badJson = await checkForLatestRelease("0.2.0", {
      fetchImpl: makeFetch(200, { tag_name: "not-a-version" }),
    });
    expect(badJson.status).toBe("error");

    const offline = await checkForLatestRelease("0.2.0", {
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    expect(offline.status).toBe("error");

    const aborted = await checkForLatestRelease("0.2.0", {
      fetchImpl: async () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      },
    });
    expect(aborted.status).toBe("error");
    if (aborted.status === "error") {
      expect(aborted.message).toContain("超时");
    }
  });
});
