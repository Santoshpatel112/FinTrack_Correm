export interface ValidationIssue {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors: ValidationIssue[];
  requestId?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface HealthCheckResponse {
  success: true;
  service: string;
  status: "ok" | "degraded";
  timestamp: string;
  dependencies?: Record<string, "connected" | "disconnected">;
}

export const REQUEST_ID_HEADER = "x-request-id";
export const AUTHENTICATED_USER_ID_HEADER = "x-user-id";
export const AUTHENTICATED_USER_EMAIL_HEADER = "x-user-email";
export const AUTHENTICATED_USER_ROLE_HEADER = "x-user-role";
export const INTERNAL_SERVICE_TOKEN_HEADER = "x-internal-token";
