export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CursorMeta {
  limit: number;
  nextCursor: string | null;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: PaginationMeta | CursorMeta;
}

export interface ErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  error: {
    statusCode: number;
    code: string;
    message: string;
    details: ErrorDetail[];
    requestId?: string;
  };
}
