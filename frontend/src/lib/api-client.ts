import type {
  AdminOverviewResponse,
  ApiErrorResponse,
  AuthResponse,
  CreateTransactionInput,
  LoginInput,
  MonthlySummaryResponse,
  NotificationsListResponse,
  NotificationRecord,
  PaginatedTransactionsResponse,
  RegisterInput,
  ThresholdSettings,
  TransactionFilterQuery,
  TransactionRecord,
  UpdateThresholdInput,
  UpdateTransactionInput,
  UserProfile,
} from "@fintrack/shared-contracts";

const GATEWAY_URL = (
  process.env.NEXT_PUBLIC_API_GATEWAY_URL ?? "http://localhost:4000"
).replace(/\/$/, "");

const ACCESS_TOKEN_KEY = "fintrack_access_token";
const REFRESH_TOKEN_KEY = "fintrack_refresh_token";
const USER_STORAGE_KEY = "fintrack_user";

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly errors: Array<{ field: string; message: string }>;

  constructor(
    statusCode: number,
    message: string,
    errors: Array<{ field: string; message: string }> = []
  ) {
    super(message);
    this.name = "ApiClientError";
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function persistAuthSession(auth: AuthResponse): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_TOKEN_KEY, auth.tokens.accessToken);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, auth.tokens.refreshToken);
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(auth.user));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  window.localStorage.removeItem(USER_STORAGE_KEY);
}

// Single-flight refresh promise prevents concurrent 401 responses from racing
// on rotating refresh tokens and triggering reuse detection.
let inflightRefreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (inflightRefreshPromise) {
    return inflightRefreshPromise;
  }

  inflightRefreshPromise = (async () => {
    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) return null;

    try {
      const response = await fetch(`${GATEWAY_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });

      if (!response.ok) {
        clearAuthSession();
        return null;
      }

      const refreshedAuth = (await response.json()) as { success: true; data: AuthResponse };
      persistAuthSession(refreshedAuth.data);
      return refreshedAuth.data.tokens.accessToken;
    } catch {
      return null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

async function requestGateway<T>(
  path: string,
  options: RequestInit = {},
  requiresAuth = true,
  allowRetry = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (requiresAuth) {
    const token = getStoredAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && requiresAuth && allowRetry) {
    const nextToken = await refreshAccessToken();
    if (nextToken) {
      return requestGateway<T>(path, options, requiresAuth, false);
    }
  }

  const responseJson = (await response.json().catch(() => null)) as
    | ({ success: true; data: T } & { message?: string })
    | ApiErrorResponse
    | null;

  if (!response.ok || !responseJson || !responseJson.success) {
    const errorPayload = responseJson as ApiErrorResponse | null;
    throw new ApiClientError(
      response.status,
      errorPayload?.message ?? "Request failed",
      errorPayload?.errors ?? []
    );
  }

  return responseJson.data;
}

export const fintrackApi = {
  async register(input: RegisterInput): Promise<AuthResponse> {
    const authSession = await requestGateway<AuthResponse>(
      "/api/auth/register",
      { method: "POST", body: JSON.stringify(input) },
      false
    );
    persistAuthSession(authSession);
    return authSession;
  },

  async login(input: LoginInput): Promise<AuthResponse> {
    const authSession = await requestGateway<AuthResponse>(
      "/api/auth/login",
      { method: "POST", body: JSON.stringify(input) },
      false
    );
    persistAuthSession(authSession);
    return authSession;
  },

  async logout(): Promise<void> {
    const refreshToken = getStoredRefreshToken();
    if (refreshToken) {
      await fetch(`${GATEWAY_URL}/api/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      }).catch(() => undefined);
    }
    clearAuthSession();
  },

  async getMe(): Promise<{ user: UserProfile }> {
    return requestGateway<{ user: UserProfile }>("/api/auth/me");
  },

  async listTransactions(
    filter: Partial<TransactionFilterQuery>
  ): Promise<PaginatedTransactionsResponse> {
    const params = new URLSearchParams();
    if (filter.month) params.set("month", filter.month);
    if (filter.type) params.set("type", filter.type);
    if (filter.category) params.set("category", filter.category);
    if (filter.page) params.set("page", String(filter.page));
    if (filter.limit) params.set("limit", String(filter.limit));

    const queryString = params.toString();
    return requestGateway<PaginatedTransactionsResponse>(
      `/api/transactions${queryString ? `?${queryString}` : ""}`
    );
  },

  async createTransaction(
    input: CreateTransactionInput
  ): Promise<{ transaction: TransactionRecord }> {
    return requestGateway<{ transaction: TransactionRecord }>("/api/transactions", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async updateTransaction(
    id: string,
    input: UpdateTransactionInput
  ): Promise<{ transaction: TransactionRecord }> {
    return requestGateway<{ transaction: TransactionRecord }>(`/api/transactions/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async deleteTransaction(id: string): Promise<void> {
    await requestGateway<unknown>(`/api/transactions/${id}`, {
      method: "DELETE",
    });
  },

  async getMonthlySummary(month: string): Promise<{ summary: MonthlySummaryResponse }> {
    const params = new URLSearchParams({ month });
    return requestGateway<{ summary: MonthlySummaryResponse }>(
      `/api/transactions/summary?${params.toString()}`
    );
  },

  async listNotifications(unreadOnly = false): Promise<NotificationsListResponse> {
    const params = new URLSearchParams();
    if (unreadOnly) params.set("unreadOnly", "true");
    const queryString = params.toString();
    return requestGateway<NotificationsListResponse>(
      `/api/notifications${queryString ? `?${queryString}` : ""}`
    );
  },

  async markNotificationRead(id: string): Promise<{ notification: NotificationRecord }> {
    return requestGateway<{ notification: NotificationRecord }>(
      `/api/notifications/${id}/read`,
      { method: "PATCH" }
    );
  },

  async getThreshold(): Promise<{ settings: ThresholdSettings }> {
    return requestGateway<{ settings: ThresholdSettings }>(
      "/api/notifications/settings/threshold"
    );
  },

  async updateThreshold(input: UpdateThresholdInput): Promise<{ settings: ThresholdSettings }> {
    return requestGateway<{ settings: ThresholdSettings }>(
      "/api/notifications/settings/threshold",
      {
        method: "PUT",
        body: JSON.stringify(input),
      }
    );
  },

  async getAdminOverview(): Promise<AdminOverviewResponse> {
    return requestGateway<AdminOverviewResponse>("/api/admin/overview");
  },
};
