import type {
  PassengerApiError,
  PassengerFlightSearchParams,
  PassengerFlightSearchResponse,
  PassengerOptionsResponse,
  PassengerBookingHoldRequest,
  PassengerBookingHoldResponse,
  PassengerPaymentResponse,
  PassengerCancelBookingResponse,
  PassengerSeatMapResponse,
  PassengerBookingsResponse,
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

export function getPassengerFlightSeats(
  flightId: string,
): Promise<PassengerSeatMapResponse> {
  return passengerApi<PassengerSeatMapResponse>(
    `/passenger/flights/${encodeURIComponent(flightId)}/seats`,
  );
}

export function createPassengerBookingHold(
  input: PassengerBookingHoldRequest,
): Promise<PassengerBookingHoldResponse> {
  return passengerApi<PassengerBookingHoldResponse>(
    "/passenger/bookings/hold",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function payPassengerBooking(
  bookingId: string,
  result: "SUCCESS" | "FAILURE",
): Promise<PassengerPaymentResponse> {
  return passengerApi<PassengerPaymentResponse>(
    `/passenger/bookings/${encodeURIComponent(bookingId)}/pay`,
    {
      method: "POST",
      body: JSON.stringify({ result }),
    },
  );
}

export function cancelPassengerBooking(
  bookingId: string,
): Promise<PassengerCancelBookingResponse> {
  return passengerApi<PassengerCancelBookingResponse>(
    `/passenger/bookings/${encodeURIComponent(bookingId)}/cancel`,
    {
      method: "POST",
    },
  );
}

export function getPassengerBookings(): Promise<PassengerBookingsResponse> {
  return passengerApi<PassengerBookingsResponse>(
    "/passenger/bookings",
  );
}