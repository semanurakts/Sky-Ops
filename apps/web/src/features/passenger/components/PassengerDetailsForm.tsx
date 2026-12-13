
import { useState, type FormEvent } from "react";

import {
  createPassengerBookingHold,
  payPassengerBooking,
} from "../passenger.api";

import type {
  PassengerBookingHoldRequest,
  PassengerBookingHoldResponse,
  PassengerFare,
  PassengerFlight,
  PassengerFlightSeat,
  PassengerPaymentResponse,
} from "../passenger.types";

interface PassengerDetailsFormProps {
  flight: PassengerFlight;
  fare: PassengerFare;
  seat: PassengerFlightSeat;
  language: "tr" | "en";
  onBack: () => void;
}

function PassengerDetailsForm({
  flight,
  fare,
  seat,
  language,
  onBack,
}: PassengerDetailsFormProps) {
  const tr = language === "tr";

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [booking, setBooking] =
    useState<PassengerBookingHoldResponse["booking"] | null>(null);
      const [isPaying, setIsPaying] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentResult, setPaymentResult] =
    useState<PassengerPaymentResponse | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting || booking) return;

    setIsSubmitting(true);
    setError("");

    const request: PassengerBookingHoldRequest = {
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim() || null,
      passengers: [
        {
          type: "ADULT",
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          dateOfBirth,
        },
      ],
      flights: [
        {
          flightId: flight.id,
          legType: "OUTBOUND",
          cabinClass: fare.cabinClass,
          seats: [
            {
              passengerIndex: 0,
              flightSeatId: seat.flightSeatId,
            },
          ],
        },
      ],
    };

    try {
      const response = await createPassengerBookingHold(request);
      setBooking(response.booking);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr
            ? "Rezervasyon oluşturulamadı."
            : "Could not create the reservation.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

    async function handlePayment(
    result: "SUCCESS" | "FAILURE",
  ): Promise<void> {
    if (!booking || isPaying || paymentResult) return;

    setIsPaying(true);
    setPaymentError("");

    try {
      const response = await payPassengerBooking(booking.id, result);
      setPaymentResult(response);
    } catch (err) {
      setPaymentError(
        err instanceof Error
          ? err.message
          : tr
            ? "Ödeme işlemi gerçekleştirilemedi."
            : "Payment could not be processed.",
      );
    } finally {
      setIsPaying(false);
    }
  }

  return (
    <section className="card shadow-sm mt-4">
      <div className="card-body p-4">
        <button
          type="button"
          className="btn btn-link text-decoration-none px-0 mb-3"
          onClick={onBack}
          disabled={isSubmitting || Boolean(booking)}
        >
          <i className="fas fa-arrow-left me-2" aria-hidden="true" />
          {tr ? "Koltuk seçimine dön" : "Back to seat selection"}
        </button>

        <h3 className="mb-2">
          {tr ? "Yolcu Bilgileri" : "Passenger Details"}
        </h3>

        <p className="text-muted mb-4">
          {tr
            ? "Lütfen yolcu ve iletişim bilgilerini eksiksiz girin."
            : "Please enter the passenger and contact details."}
        </p>

        <div className="alert alert-light border">
          <strong>{flight.flightNo}</strong>
          {" · "}
          {flight.originAirport?.code}
          {" → "}
          {flight.destinationAirport?.code}
          {" · "}
          {tr ? "Koltuk:" : "Seat:"} <strong>{seat.seatNumber}</strong>
          {" · "}
          {fare.cabinClass}
        </div>

        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}

        {booking ? (
          <div
  className={`alert ${
    !paymentResult
      ? "alert-success"
      : paymentResult.bookingStatus === "CONFIRMED"
        ? "alert-success"
        : "alert-warning"
  } mb-0`}
  role="status"
>
<h5>
  {!paymentResult
    ? tr
      ? "Rezervasyon geçici olarak oluşturuldu!"
      : "Reservation hold created!"
    : paymentResult.bookingStatus === "CONFIRMED"
      ? tr
        ? "Ödeme başarılı! Biletin onaylandı."
        : "Payment successful! Your ticket is confirmed."
      : tr
        ? "Ödeme başarısız. Rezervasyon iptal edildi."
        : "Payment failed. Reservation cancelled."}
</h5>

            <p className="mb-2">
              {tr ? "Rezervasyon kodu:" : "Booking reference:"}{" "}
              <strong>{booking.bookingReference}</strong>
            </p>

            <p className="mb-2">
              {tr ? "Toplam tutar:" : "Total amount:"}{" "}
              <strong>
                {booking.totalAmount} {booking.currency}
              </strong>
            </p>

            <p className="mb-2">
              {tr ? "Bekletme bitişi:" : "Hold expires:"}{" "}
              <strong>
                {new Date(booking.expiresAt).toLocaleString(
                  tr ? "tr-TR" : "en-US",
                )}
              </strong>
            </p>

{paymentError && (
  <div className="alert alert-danger mt-3" role="alert">
    {paymentError}
  </div>
)}

{paymentResult ? (
  <div className="mt-3">
    <p>
      {tr ? "Ödeme durumu:" : "Payment status:"}{" "}
      <strong>{paymentResult.payment.status}</strong>
    </p>

    <p>
      {tr ? "İşlem referansı:" : "Transaction reference:"}{" "}
      <strong>{paymentResult.payment.transactionReference}</strong>
    </p>

    <p className="mb-0">
      {tr
        ? "İşlem yöntemi: Demo ödeme (gerçek para tahsil edilmedi)."
        : "Method: Simulated payment (no real money charged)."}
    </p>

    {paymentResult.bookingStatus !== "CONFIRMED" && (
      <button
        type="button"
        className="btn btn-outline-primary mt-3"
        onClick={onBack}
      >
        {tr ? "Yeni koltuk seç" : "Choose another seat"}
      </button>
    )}
  </div>
) : (
  <div className="border rounded p-3 mt-3">
    <h6>
      {tr ? "Demo ödeme işlemi" : "Simulated payment"}
    </h6>

    <p className="small text-muted">
      {tr
        ? "Bu işlem yalnızca test amaçlıdır. Gerçek para tahsil edilmeyecektir."
        : "This is a test only. No real money will be charged."}
    </p>

    <div className="d-flex flex-wrap gap-2">
      <button
        type="button"
        className="btn btn-success"
        disabled={isPaying}
        onClick={() => void handlePayment("SUCCESS")}
      >
        {isPaying
          ? tr ? "İşleniyor..." : "Processing..."
          : tr ? "Başarılı Ödeme Simülasyonu" : "Simulate Successful Payment"}
      </button>

      <button
        type="button"
        className="btn btn-outline-danger"
        disabled={isPaying}
        onClick={() => void handlePayment("FAILURE")}
      >
        {tr ? "Başarısız Ödeme Simülasyonu" : "Simulate Failed Payment"}
      </button>
    </div>
  </div>
)}
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="row g-3">
              <div className="col-md-6">
                <label htmlFor="passengerFirstName" className="form-label">
                  {tr ? "Ad" : "First name"}
                </label>
                <input
                  id="passengerFirstName"
                  type="text"
                  className="form-control"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  autoComplete="given-name"
                  maxLength={100}
                  required
                />
              </div>

              <div className="col-md-6">
                <label htmlFor="passengerLastName" className="form-label">
                  {tr ? "Soyad" : "Last name"}
                </label>
                <input
                  id="passengerLastName"
                  type="text"
                  className="form-control"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  autoComplete="family-name"
                  maxLength={100}
                  required
                />
              </div>

              <div className="col-md-6">
                <label htmlFor="passengerDateOfBirth" className="form-label">
                  {tr ? "Doğum tarihi" : "Date of birth"}
                </label>
                <input
                  id="passengerDateOfBirth"
                  type="date"
                  className="form-control"
                  value={dateOfBirth}
                  onChange={(event) => setDateOfBirth(event.target.value)}
                  max={today}
                  required
                />
              </div>

              <div className="col-md-6">
                <label htmlFor="passengerContactEmail" className="form-label">
                  {tr ? "E-posta adresi" : "Email address"}
                </label>
                <input
                  id="passengerContactEmail"
                  type="email"
                  className="form-control"
                  value={contactEmail}
                  onChange={(event) => setContactEmail(event.target.value)}
                  autoComplete="email"
                  maxLength={254}
                  required
                />
              </div>

              <div className="col-12">
                <label htmlFor="passengerContactPhone" className="form-label">
                  {tr ? "Telefon numarası (isteğe bağlı)" : "Phone number (optional)"}
                </label>
                <input
                  id="passengerContactPhone"
                  type="tel"
                  className="form-control"
                  value={contactPhone}
                  onChange={(event) => setContactPhone(event.target.value)}
                  autoComplete="tel"
                  maxLength={30}
                />
              </div>
            </div>

            <div className="d-flex justify-content-end mt-4">
              <button
                type="submit"
                className="btn btn-primary px-4"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin me-2" />
                    {tr ? "Rezervasyon oluşturuluyor..." : "Creating reservation..."}
                  </>
                ) : (
                  <>
                    {tr ? "Rezervasyon Oluştur" : "Create Reservation"}
                    <i className="fas fa-arrow-right ms-2" />
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

export default PassengerDetailsForm;
