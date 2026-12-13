
import { useEffect, useState } from "react";

import {
  getPassengerFlightSeats,
} from "../passenger.api";

import type {
  PassengerFlight,
  PassengerFare,
  PassengerFlightSeat,
  PassengerCabinClass,
  PassengerSeatMapResponse,
} from "../passenger.types";

import "./PassengerBookingFlow.css";

interface PassengerBookingFlowProps {
  flight: PassengerFlight;
  language: "tr" | "en";
  onBack: () => void;
  onContinue: (selection: {
    fare: PassengerFare;
    seat: PassengerFlightSeat;
  }) => void;
}

function PassengerBookingFlow({
  flight,
  language,
  onBack,
  onContinue,
}: PassengerBookingFlowProps) {
  const tr = language === "tr";

  const [seatMap, setSeatMap] =
    useState<PassengerSeatMapResponse | null>(null);

  const [selectedCabin, setSelectedCabin] =
    useState<PassengerCabinClass | null>(null);

  const [selectedSeatId, setSelectedSeatId] =
    useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    setIsLoading(true);
    setError("");
    setSeatMap(null);
    setSelectedCabin(null);
    setSelectedSeatId(null);

    getPassengerFlightSeats(flight.id)
      .then((response) => {
        if (active) {
          setSeatMap(response);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setError(
            error instanceof Error
              ? error.message
              : "Seat information could not be loaded.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [flight.id]);

  const selectedFare = flight.fares.find(
    (fare) => fare.cabinClass === selectedCabin,
  );

  const cabinSeats = seatMap?.seats.filter(
    (seat) => seat.cabinClass === selectedCabin,
  ) ?? [];

  const selectedSeat = cabinSeats.find(
    (seat) => seat.flightSeatId === selectedSeatId,
  );

  const rowNumbers = Array.from(
    new Set(cabinSeats.map((seat) => seat.rowNumber)),
  ).sort((a, b) => a - b);

  function formatPrice(fare: PassengerFare): string {
    const amount = Number(fare.adultPrice);

    if (!Number.isFinite(amount)) {
      return `${fare.adultPrice} ${fare.currency}`;
    }

    return new Intl.NumberFormat(
      tr ? "tr-TR" : "en-US",
      {
        style: "currency",
        currency: fare.currency,
        maximumFractionDigits: 2,
      },
    ).format(amount);
  }

  function getCabinLabel(cabin: PassengerCabinClass): string {
    const labels = {
      ECONOMY: tr ? "Ekonomi" : "Economy",
      BUSINESS: tr ? "Business" : "Business",
      FIRST: tr ? "First Class" : "First Class",
    };

    return labels[cabin];
  }

  function getSeatStatusLabel(status: PassengerFlightSeat["status"]) {
    if (status === "AVAILABLE") {
      return tr ? "Boş" : "Available";
    }

    if (status === "HELD") {
      return tr ? "Bekletiliyor" : "Held";
    }

    return tr ? "Dolu" : "Occupied";
  }

  return (
    <section className="passenger-booking-flow">
      <div className="passenger-booking-header">
        <button
          type="button"
          className="passenger-booking-back"
          onClick={onBack}
        >
          <i className="fa-solid fa-arrow-left" aria-hidden="true" />
          {tr ? "Uçuşlara Dön" : "Back to flights"}
        </button>

        <div className="passenger-booking-flight-info">
          <span>{flight.airline?.name ?? "SkyOps Airlines"}</span>
          <strong>{flight.flightNo}</strong>
          <p>
            {flight.originAirport?.code}
            {" → "}
            {flight.destinationAirport?.code}
            {" · "}
            {flight.departureDate}
            {" · "}
            {flight.departureTime}
          </p>
        </div>
      </div>

      <div className="passenger-booking-step">
        <span className="active">1</span>
        <div>
          <strong>{tr ? "Sınıf seçimi" : "Cabin selection"}</strong>
          <small>{tr ? "Uçuş sınıfını belirleyin" : "Choose your cabin"}</small>
        </div>

        <span className={selectedSeat ? "active" : ""}>2</span>
        <div>
          <strong>{tr ? "Koltuk seçimi" : "Seat selection"}</strong>
          <small>{tr ? "Koltuk belirleyin" : "Choose your seat"}</small>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          {error}
        </div>
      )}

      <div className="passenger-cabin-section">
        <h3>{tr ? "Kabin sınıfınızı seçin" : "Choose your cabin class"}</h3>

        <div className="passenger-cabin-options">
          {flight.fares.map((fare) => {
            const active = selectedCabin === fare.cabinClass;

            return (
              <button
                type="button"
                key={fare.cabinClass}
                className={`passenger-cabin-option ${active ? "selected" : ""}`}
                aria-pressed={active}
                onClick={() => {
                  setSelectedCabin(fare.cabinClass);
                  setSelectedSeatId(null);
                }}
              >
                <span className="passenger-cabin-name">
                  {getCabinLabel(fare.cabinClass)}
                </span>

                <strong>{formatPrice(fare)}</strong>

                <small>
                  {fare.availableSeats}{" "}
                  {tr ? "müsait koltuk" : "available seats"}
                </small>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading && (
        <div className="text-center py-4">
          <i className="fas fa-spinner fa-spin me-2" />
          {tr ? "Koltuklar yükleniyor..." : "Loading seats..."}
        </div>
      )}

      {!isLoading && seatMap && selectedCabin && (
        <div className="passenger-seat-section">
          <div className="passenger-seat-heading">
            <div>
              <h3>{tr ? "Koltuk seçimi" : "Seat selection"}</h3>
              <p>
                {tr
                  ? `${getCabinLabel(selectedCabin)} sınıfından bir koltuk seçin.`
                  : `Choose a seat in ${getCabinLabel(selectedCabin)}.`}
              </p>
            </div>

            <span>
              {cabinSeats.filter((seat) => seat.status === "AVAILABLE").length}
              {" "}
              {tr ? "boş koltuk" : "available"}
            </span>
          </div>

          <div className="passenger-seat-legend">
            <span><i className="seat-legend available" />{tr ? "Boş" : "Available"}</span>
            <span><i className="seat-legend selected" />{tr ? "Seçili" : "Selected"}</span>
            <span><i className="seat-legend occupied" />{tr ? "Dolu" : "Occupied"}</span>
          </div>

          <div className="passenger-seat-aircraft">
            <div className="passenger-seat-cockpit">
              <i className="fas fa-plane" aria-hidden="true" />
              <span>{tr ? "Ön taraf" : "Front"}</span>
            </div>

            {rowNumbers.length === 0 && (
              <p>{tr ? "Bu sınıfta koltuk bulunamadı." : "No seats found in this cabin."}</p>
            )}

            {rowNumbers.map((rowNumber) => {
              const rowSeats = cabinSeats
                .filter((seat) => seat.rowNumber === rowNumber)
                .sort((a, b) =>
                  a.columnLetter.localeCompare(b.columnLetter),
                );

              return (
                <div className="passenger-seat-row" key={rowNumber}>
                  <span className="passenger-seat-row-number">
                    {rowNumber}
                  </span>

                  {rowSeats.map((seat) => {
                    const available = seat.status === "AVAILABLE";
                    const selected = selectedSeatId === seat.flightSeatId;

                    return (
                      <button
                        type="button"
                        key={seat.flightSeatId}
                        disabled={!available}
                        aria-pressed={selected}
                        aria-label={`${seat.seatNumber}: ${getSeatStatusLabel(seat.status)}`}
                        title={`${seat.seatNumber} - ${getSeatStatusLabel(seat.status)}`}
                        className={`passenger-seat ${available ? "available" : "occupied"} ${selected ? "selected" : ""}`}
                        onClick={() => {
                          setSelectedSeatId(
                            selected ? null : seat.flightSeatId,
                          );
                        }}
                      >
                        {seat.seatNumber}
                      </button>
                    );
                  })}
                </div>
              );
            })}

            <div className="passenger-seat-tail">
              <i className="fas fa-plane" aria-hidden="true" />
            </div>
          </div>

          {selectedSeat && selectedFare && (
            <div className="passenger-seat-selection-summary">
              <div>
                <small>{tr ? "Seçilen koltuk" : "Selected seat"}</small>
                <strong>{selectedSeat.seatNumber}</strong>
              </div>

              <div>
                <small>{tr ? "Sınıf" : "Cabin"}</small>
                <strong>{getCabinLabel(selectedCabin!)}</strong>
              </div>

              <div>
                <small>{tr ? "Yetişkin ücreti" : "Adult fare"}</small>
                <strong>{formatPrice(selectedFare)}</strong>
              </div>
            </div>
          )}

          <button
            type="button"
            className="passenger-booking-continue"
            disabled={!selectedFare || !selectedSeat}
            onClick={() => {
              if (selectedFare && selectedSeat) {
                onContinue({
                  fare: selectedFare,
                  seat: selectedSeat,
                });
              }
            }}
          >
            {tr ? "Yolcu bilgilerine devam et" : "Continue to passenger details"}
            <i className="fas fa-arrow-right" aria-hidden="true" />
          </button>
        </div>
      )}

      {!isLoading && !seatMap && !error && (
        <div className="alert alert-warning">
          {tr ? "Koltuk bilgileri bulunamadı." : "Seat information is unavailable."}
        </div>
      )}
    </section>
  );
}

export default PassengerBookingFlow;
