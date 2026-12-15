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

export type PassengerCabinClass =
  | "ECONOMY"
  | "BUSINESS"
  | "FIRST";

export interface PassengerFare {
  cabinClass: "ECONOMY" | "BUSINESS" | "FIRST";
  adultPrice: string | number;
  childPrice: string | number;
  infantPrice: string | number;
  currency: string;
  availableSeats: number;
}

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

  fares: PassengerFare[];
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

export type PassengerSeatStatus =
  | "AVAILABLE"
  | "HELD"
  | "CONFIRMED";

export interface PassengerFlightSeat {
  flightSeatId: string;
  seatNumber: string;
  rowNumber: number;
  columnLetter: string;
  cabinClass: PassengerCabinClass;
  isExitRow: boolean;
  isExtraLegroom: boolean;
  status: PassengerSeatStatus;
}

export interface PassengerSeatMapResponse {
  flightId: string;
  seats: PassengerFlightSeat[];
  summary: {
    totalSeats: number;
    availableSeats: number;
    heldSeats: number;
    confirmedSeats: number;
  };
}

export interface PassengerBookingHoldRequest {
  contactEmail: string;
  contactPhone: string | null;
  passengers: Array<{
    type: "ADULT" | "CHILD" | "INFANT";
    firstName: string;
    lastName: string;
    dateOfBirth: string;
  }>;
  flights: Array<{
    flightId: string;
    legType: "OUTBOUND" | "RETURN";
    cabinClass: PassengerCabinClass;
    seats: Array<{
      passengerIndex: number;
      flightSeatId: string;
    }>;
  }>;
}

export interface PassengerBookingHoldResponse {
  booking: {
    id: string;
    bookingReference: string;
    status: string;
    totalAmount: string;
    currency: string;
    expiresAt: string;
  };
}

export interface PassengerPaymentResponse {
  simulation: boolean;
  bookingId: string;
  bookingStatus: string;
  payment: {
    id: string;
    transactionReference: string;
    status: string;
    amount: string;
    currency: string;
    method: string;
  };
}

export interface PassengerCancelBookingResponse {
  bookingId: string;
  bookingStatus: "CANCELLED";
  cancelledAt: string;
  releasedSeats: number;
}

export interface PassengerBookingRecord {
  id: string;
  bookingReference: string;
  status: string;
  contactEmail: string;
  contactPhone: string | null;
  currency: string;
  totalAmount: string;
  expiresAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;

  passengers: Array<{
    id: string;
    type: "ADULT" | "CHILD" | "INFANT";
    firstName: string;
    lastName: string;
    dateOfBirth: string;
  }>;

  flights: Array<{
    id: string;
    legType: "OUTBOUND" | "RETURN";
    cabinClass: PassengerCabinClass;
    fareAmount: string;

    flight: {
      id: string;
      flightNo: string;
      departureDate: string;
      departureTime: string;
      gate: string | null;
      status: string;
      originAirport: {
        code: string;
        name: string;
      } | null;
      destinationAirport: {
        code: string;
        name: string;
      } | null;
    };

    seats: Array<{
      id: string;
      status: string;
      holdExpiresAt: string | null;
      seatNumber: string;
      bookingPassenger: {
        id: string;
        firstName: string;
        lastName: string;
      };
    }>;
  }>;

  payments: Array<{
    id: string;
    amount: string;
    currency: string;
    method: string;
    status: string;
    transactionReference: string;
    createdAt: string;
  }>;
}

export interface PassengerBookingsResponse {
  bookings: PassengerBookingRecord[];
}