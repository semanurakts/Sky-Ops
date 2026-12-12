export interface PassengerAirportOption {
  id: string;
  code: string;
  name: string;
  city: {
    id: string;
    name: string;
    country: {
      id: string;
      name: string;
    };
  };
}

export interface PassengerOptionsResponse {
  airports: PassengerAirportOption[];
}

export type PassengerFlightStatus = "SCHEDULED" | "DELAYED";

export interface PassengerFlight {
  id: string;
  flightNo: string;
  route: string;
  departureDate: string;
  departureTime: string;
  status: PassengerFlightStatus;
  durationMinutes: number | null;

  airline: {
    name: string;
    code: string;
  } | null;

  originAirport: {
    id: string;
    code: string;
    name: string;
    city: {
      name: string;
    };
  } | null;

  destinationAirport: {
    id: string;
    code: string;
    name: string;
    city: {
      name: string;
    };
  } | null;
}

export interface PassengerFlightSearchResponse {
  outboundFlights: PassengerFlight[];
  returnFlights: PassengerFlight[];
}

export interface PassengerFlightSearchParams {
  originAirportId: string;
  destinationAirportId: string;
  departureDate: string;
  returnDate?: string;
}

export interface PassengerApiError {
  error?: {
    code?: string;
    message?: string;
  };
}