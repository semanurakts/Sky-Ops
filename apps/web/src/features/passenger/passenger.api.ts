import type {
  PassengerApiError,
  PassengerFlightSearchParams,
  PassengerFlightSearchResponse,
  PassengerOptionsResponse,
} from "./passenger.types";

async function passengerApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = result as PassengerApiError | null;

    throw new Error(
      error?.error?.message ??
        `Request failed with status ${response.status}`,
    );
  }

  return result as T;
}

export function getPassengerOptions(): Promise<PassengerOptionsResponse> {
  return passengerApi<PassengerOptionsResponse>(
    "/passenger/options",
  );
}

export function searchPassengerFlights(
  params: PassengerFlightSearchParams,
): Promise<PassengerFlightSearchResponse> {
  const query = new URLSearchParams({
    originAirportId: params.originAirportId,
    destinationAirportId: params.destinationAirportId,
    departureDate: params.departureDate,
  });

  if (params.returnDate) {
    query.set("returnDate", params.returnDate);
  }

  return passengerApi<PassengerFlightSearchResponse>(
    `/passenger/flights?${query.toString()}`,
  );
}