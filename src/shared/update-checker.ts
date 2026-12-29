import packageJson from "../../package.json";

export const CURRENT_APP_VERSION: string = packageJson.version;
export const GITHUB_REPO_SLUG = "AhZhe9341/desk-cultivation" as const;
export const GITHUB_LATEST_RELEASE_API =
  `https://api.github.com/repos/${GITHUB_REPO_SLUG}/releases/latest` as const;
export const GITHUB_RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_SLUG}/releases` as const;
export const UPDATE_CHECK_TIMEOUT_MS = 6000;

export interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: string | null;
}

export type UpdateCheckResult =
  | {
      readonly status: "update_available";
      readonly currentVersion: string;
      readonly latestVersion: string;
      readonly releaseUrl: string;
      readonly releaseName: string;
    }
  | {
      readonly status: "up_to_date";
      readonly currentVersion: string;
      readonly latestVersion: string;
    }
  | {
      readonly status: "error";
      readonly message: string;
    };

export type FetchLike = (
  input: string,
  init?: {
    readonly method?: string;
    readonly headers?: Readonly<Record<string, string>>;
    readonly signal?: AbortSignal;
  },
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}>;

export interface CheckUpdatesOptions {
  readonly fetchImpl?: FetchLike;
  readonly timeoutMs?: number;
}

const SEMVER_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/;
const SAFE_RELEASE_URL_PREFIX = `https://github.com/${GITHUB_REPO_SLUG}/releases`;

export function parseSemver(raw: string): ParsedSemver | null {
  const match = SEMVER_RE.exec(raw.trim());
  if (match === null) {
    return null;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const prerelease = match[4] ?? null;
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }
  return { major, minor, patch, prerelease };
}

/** Compare two SemVer strings (`1` if a > b, `-1` if a < b, `0` if equal or unparseable). */
export function compareSemver(aRaw: string, bRaw: string): number {
  const a = parseSemver(aRaw);
  const b = parseSemver(bRaw);
  if (a === null || b === null) {
    return 0;
  }
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  return a.prerelease > b.prerelease ? 1 : -1;
}

export function isSafeReleaseUrl(raw: unknown): raw is string {
  return typeof raw === "string" && raw.startsWith(SAFE_RELEASE_URL_PREFIX);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Manual, read-only check against GitHub Releases latest endpoint.
 * Never invoked automatically; carries zero user or telemetry data.
 */
export async function checkForLatestRelease(
  currentVersion: string = CURRENT_APP_VERSION,
  options?: CheckUpdatesOptions,
): Promise<UpdateCheckResult> {
  const fetchFn: FetchLike | undefined =
    options?.fetchImpl ?? (typeof globalThis.fetch === "function" ? globalThis.fetch : undefined);
  if (fetchFn === undefined) {
    return { status: "error", message: "当前运行环境不支持网络查询。" };
  }

  const timeoutMs = options?.timeoutMs ?? UPDATE_CHECK_TIMEOUT_MS;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer =
    controller !== null ? globalThis.setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetchFn(GITHUB_LATEST_RELEASE_API, {
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
      ...(controller !== null ? { signal: controller.signal } : {}),
    });

    if (res.status === 404) {
      return { status: "up_to_date", currentVersion, latestVersion: currentVersion };
    }
    if (res.status === 403 || res.status === 429) {
      return { status: "error", message: "GitHub 查询频率受限，请稍后再试。" };
    }
    if (!res.ok) {
      return { status: "error", message: `检查更新失败（HTTP ${res.status}）。` };
    }

    const payload = await res.json();
    if (!isRecord(payload)) {
      return { status: "error", message: "更新响应格式异常。" };
    }

    // Never prompt for drafts or prereleases.
    if (payload.draft === true || payload.prerelease === true) {
      return { status: "up_to_date", currentVersion, latestVersion: currentVersion };
    }

    const tagName = typeof payload.tag_name === "string" ? payload.tag_name.trim() : "";
    const parsedLatest = parseSemver(tagName);
    if (parsedLatest === null || parsedLatest.prerelease !== null) {
      return { status: "error", message: "未能解析最新版本号。" };
    }

    const latestVersion = `${parsedLatest.major}.${parsedLatest.minor}.${parsedLatest.patch}`;
    if (compareSemver(latestVersion, currentVersion) > 0) {
      const releaseUrl = isSafeReleaseUrl(payload.html_url)
        ? payload.html_url
        : GITHUB_RELEASES_PAGE_URL;
      const releaseName =
        typeof payload.name === "string" && payload.name.trim().length > 0
          ? payload.name.trim()
          : `v${latestVersion}`;
      return {
        status: "update_available",
        currentVersion,
        latestVersion,
        releaseUrl,
        releaseName,
      };
    }

    return { status: "up_to_date", currentVersion, latestVersion };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      status: "error",
      message: isAbort ? "检查更新超时，请确认网络后重试。" : "无法连接 GitHub（离线或网络受限）。",
    };
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}
