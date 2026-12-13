
import { useEffect, useState } from "react";

import { getPassengerBookings } from "../passenger.api";

import type {
  PassengerBookingRecord,
} from "../passenger.types";

interface PassengerBookingsViewProps {
  language: "tr" | "en";
  onBack: () => void;
}

function PassengerBookingsView({
  language,
  onBack,
}: PassengerBookingsViewProps) {
  const tr = language === "tr";

  const [bookings, setBookings] = useState<PassengerBookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    setIsLoading(true);
    setError("");

    getPassengerBookings()
      .then((response) => {
        if (active) {
          setBookings(response.bookings);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : tr
                ? "Rezervasyonlar yüklenemedi."
                : "Could not load bookings.",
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
  }, [reloadKey, tr]);

  function bookingStatusLabel(status: string): string {
    const labels: Record<string, { tr: string; en: string }> = {
      PENDING: { tr: "Ödeme Bekliyor", en: "Pending Payment" },
      CONFIRMED: { tr: "Onaylandı", en: "Confirmed" },
      CANCELLED: { tr: "İptal Edildi", en: "Cancelled" },
      EXPIRED: { tr: "Süresi Doldu", en: "Expired" },
    };

    return labels[status]
      ? labels[status][tr ? "tr" : "en"]
      : status;
  }

  function bookingStatusClass(status: string): string {
    if (status === "CONFIRMED") return "text-bg-success";
    if (status === "PENDING") return "text-bg-warning";
    if (status === "CANCELLED" || status === "EXPIRED") {
      return "text-bg-secondary";
    }
    return "text-bg-info";
  }

  function formatDate(value: string): string {
    const date = new Date(`${value.slice(0, 10)}T00:00:00`);

    if (Number.isNaN(date.getTime())) return value;

    return new Intl.DateTimeFormat(
      tr ? "tr-TR" : "en-US",
      {
        day: "2-digit",
        month: "long",
        year: "numeric",
      },
    ).format(date);
  }

  function formatAmount(amount: string, currency: string): string {
    const value = Number(amount);

    if (!Number.isFinite(value)) return `${amount} ${currency}`;

    return new Intl.NumberFormat(
      tr ? "tr-TR" : "en-US",
      {
        style: "currency",
        currency,
      },
    ).format(value);
  }

  return (
    <section className="container py-4">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
        <div>
          <h2 className="mb-1">
            {tr ? "Biletlerim" : "My Tickets"}
          </h2>
          <p className="text-muted mb-0">
            {tr
              ? "Rezervasyonlarını ve uçuş bilgilerini görüntüle."
              : "View your reservations and flight details."}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-outline-primary"
          onClick={onBack}
        >
          <i className="fas fa-arrow-left me-2" aria-hidden="true" />
          {tr ? "Uçuş aramaya dön" : "Back to flight search"}
        </button>
      </div>

      {isLoading && (
        <div className="text-center py-5">
          <i className="fas fa-spinner fa-spin fa-2x text-primary" />
          <p className="text-muted mt-3">
            {tr ? "Rezervasyonlar yükleniyor..." : "Loading bookings..."}
          </p>
        </div>
      )}

      {!isLoading && error && (
        <div className="alert alert-danger" role="alert">
          <p className="mb-2">{error}</p>
          <button
            type="button"
            className="btn btn-sm btn-outline-danger"
            onClick={() => setReloadKey((current) => current + 1)}
          >
            {tr ? "Tekrar dene" : "Try again"}
          </button>
        </div>
      )}

      {!isLoading && !error && bookings.length === 0 && (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <i className="fas fa-ticket-alt fa-3x text-muted mb-3" />
            <h5>
              {tr ? "Henüz rezervasyonun yok." : "No bookings yet."}
            </h5>
            <p className="text-muted mb-3">
              {tr
                ? "İlk uçuşunu arayarak yolculuğuna başlayabilirsin."
                : "Search for your first flight to get started."}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onBack}
            >
              {tr ? "Uçuş ara" : "Search flights"}
            </button>
          </div>
        </div>
      )}

      {!isLoading && !error && bookings.length > 0 && (
        <div className="d-flex flex-column gap-3">
          {bookings.map((booking) => (
            <article className="card shadow-sm" key={booking.id}>
              <div className="card-body p-4">
                <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-3">
                  <div>
                    <small className="text-muted">
                      {tr ? "Rezervasyon kodu" : "Booking reference"}
                    </small>
                    <h5 className="mb-0 fw-bold">
                      {booking.bookingReference}
                    </h5>
                  </div>

                  <span
                    className={`badge ${bookingStatusClass(booking.status)}`}
                  >
                    {bookingStatusLabel(booking.status)}
                  </span>
                </div>

                <div className="border-top pt-3">
                  {booking.flights.map((bookingFlight) => {
                    const flight = bookingFlight.flight;

                    return (
                      <div
                        className="mb-4"
                        key={bookingFlight.id}
                      >
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                          <h5 className="mb-0">
                            {flight.flightNo}
                          </h5>
                          <span className="badge text-bg-light border">
                            {bookingFlight.cabinClass}
                          </span>
                        </div>

                        <div className="row g-3">
                          <div className="col-md-5">
                            <small className="text-muted">
                              {tr ? "Kalkış" : "Departure"}
                            </small>
                            <h5 className="mb-1">
                              {flight.originAirport?.code ?? "—"}
                            </h5>
                            <p className="small text-muted mb-0">
                              {flight.originAirport?.name ?? ""}
                            </p>
                          </div>

                          <div className="col-md-2 text-center align-self-center">
                            <i className="fas fa-plane text-primary" />
                          </div>

                          <div className="col-md-5">
                            <small className="text-muted">
                              {tr ? "Varış" : "Arrival"}
                            </small>
                            <h5 className="mb-1">
                              {flight.destinationAirport?.code ?? "—"}
                            </h5>
                            <p className="small text-muted mb-0">
                              {flight.destinationAirport?.name ?? ""}
                            </p>
                          </div>
                        </div>

                        <div className="row g-3 mt-2">
                          <div className="col-sm-4">
                            <small className="text-muted">
                              {tr ? "Uçuş tarihi" : "Flight date"}
                            </small>
                            <p className="fw-semibold mb-0">
                              {formatDate(flight.departureDate)}
                            </p>
                          </div>

                          <div className="col-sm-4">
                            <small className="text-muted">
                              {tr ? "Kalkış saati" : "Departure time"}
                            </small>
                            <p className="fw-semibold mb-0">
                              {flight.departureTime}
                            </p>
                          </div>

                          <div className="col-sm-4">
                            <small className="text-muted">
                              {tr ? "Kapı" : "Gate"}
                            </small>
                            <p className="fw-semibold mb-0">
                              {flight.gate ?? "—"}
                            </p>
                          </div>
                        </div>

                        {bookingFlight.seats.length > 0 && (
                          <div className="mt-3">
                            <small className="text-muted">
                              {tr ? "Koltuklar" : "Seats"}
                            </small>
                            <div className="d-flex flex-wrap gap-2 mt-1">
                              {bookingFlight.seats.map((seat) => (
                                <span
                                  className="badge text-bg-light border text-dark"
                                  key={seat.id}
                                >
                                  {seat.seatNumber}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="border-top pt-3">
                  <h6>
                    {tr ? "Yolcular" : "Passengers"}
                  </h6>
                  {booking.passengers.map((passenger) => (
                    <p className="mb-1" key={passenger.id}>
                      {passenger.firstName} {passenger.lastName}
                      <small className="text-muted ms-2">
                        {passenger.type}
                      </small>
                    </p>
                  ))}
                </div>

                <div className="border-top mt-3 pt-3 d-flex justify-content-between align-items-start flex-wrap gap-3">
                  <div>
                    <small className="text-muted">
                      {tr ? "Toplam tutar" : "Total amount"}
                    </small>
                    <h5 className="mb-0">
                      {formatAmount(booking.totalAmount, booking.currency)}
                    </h5>
                  </div>

                  <div className="text-end">
                    <small className="text-muted d-block">
                      {tr ? "Ödeme durumu" : "Payment status"}
                    </small>
                    {booking.payments.length > 0 ? (
                      booking.payments.map((payment) => (
                        <span
                          className={`badge ${
                            payment.status === "SUCCEEDED"
                              ? "text-bg-success"
                              : "text-bg-secondary"
                          }`}
                          key={payment.id}
                        >
                          {payment.status}
                        </span>
                      ))
                    ) : (
                      <span className="text-muted">
                        {tr ? "Ödeme kaydı yok" : "No payment record"}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-muted small mt-3">
                  {tr ? "Oluşturulma tarihi:" : "Created:"}{" "}
                  {new Date(booking.createdAt).toLocaleString(
                    tr ? "tr-TR" : "en-US",
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default PassengerBookingsView;
