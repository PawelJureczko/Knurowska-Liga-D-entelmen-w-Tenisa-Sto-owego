export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options?: { method?: string; body?: unknown; key?: string },
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options?.method || "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers:
      options?.body !== undefined
        ? {
            "Content-Type": "application/json",
            "Idempotency-Key": options.key || crypto.randomUUID(),
          }
        : {},
    body:
      options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  }).catch(() => {
    throw new ApiError(
      "Brak połączenia z ligą. Sprawdź internet i spróbuj ponownie.",
      0,
    );
  });
  const result = await response.json().catch(() => {
    throw new ApiError(
      "Serwer jest chwilowo niedostępny. Spróbuj ponownie później.",
      response.status,
    );
  });
  if (!response.ok)
    throw new ApiError(
      result.error || "Nie udało się połączyć z ligą.",
      response.status,
    );
  return result;
}
