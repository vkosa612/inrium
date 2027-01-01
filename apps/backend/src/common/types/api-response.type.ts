export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  statusCode: number;
  message: string | string[];
  error: string;
  /** Машинозчитуваний код (CSRF_INVALID, CAPTCHA_REQUIRED, …), якщо є. */
  code?: string;
  path: string;
  requestId?: string;
  timestamp: string;
}
