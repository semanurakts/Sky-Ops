
import { useEffect, useState } from "react";

import {
  cancelPassengerBooking,
  getPassengerBookings,
} from "../passenger.api";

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
    const [downloadingBookingId, setDownloadingBookingId] =
    useState<string | null>(null);

  const [pdfError, setPdfError] = useState("");

    const [cancellingBookingId, setCancellingBookingId] =
    useState<string | null>(null);

  const [cancelError, setCancelError] = useState<{
    bookingId: string;
    message: string;
  } | null>(null);

  const [bookingToCancel, setBookingToCancel] =
  useState<PassengerBookingRecord | null>(null);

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

async function handleCancelBooking(
  booking: PassengerBookingRecord,
): Promise<void> {
  if (
    (booking.status !== "PENDING" &&
      booking.status !== "CONFIRMED") ||
    cancellingBookingId !== null
  ) {
    return;
  }

  setCancellingBookingId(booking.id);
  setCancelError(null);

  try {
    await cancelPassengerBooking(booking.id);

    setBookingToCancel(null);
    setReloadKey((current) => current + 1);
  } catch (err) {
    setCancelError({
      bookingId: booking.id,
      message:
        err instanceof Error
          ? err.message
          : tr
            ? "Rezervasyon iptal edilemedi."
            : "Could not cancel the booking.",
    });
  } finally {
    setCancellingBookingId(null);
  }
}

  async function handleDownloadPDF(
    booking: PassengerBookingRecord,
  ): Promise<void> {
    if (booking.status !== "CONFIRMED" || downloadingBookingId) {
      return;
    }

    setDownloadingBookingId(booking.id);
    setPdfError("");

    let exportHost: HTMLDivElement | null = null;

    const escapeHtml = (value: unknown): string =>
      String(value ?? "—").replace(/[&<>"']/g, (character) => {
        const entities: Record<string, string> = {
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        };

        return entities[character]!;
      });

    try {
      const [
        { jsPDF },
        { default: html2canvas },
        QRCode,
      ] = await Promise.all([
        import("jspdf"),
        import("html2canvas"),
        import("qrcode"),
      ]);

      if (booking.flights.length === 0) {
        throw new Error("No flight information is available.");
      }

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true,
      });

      for (
        let flightIndex = 0;
        flightIndex < booking.flights.length;
        flightIndex++
      ) {
        const bookingFlight = booking.flights[flightIndex]!;
        const flight = bookingFlight.flight;

        const qrDataUrl = await QRCode.toDataURL(
          booking.bookingReference,
          {
            errorCorrectionLevel: "M",
            margin: 1,
            width: 280,
          },
        );

        const passengerRows = booking.passengers.map((passenger) => {
          const assignedSeat = bookingFlight.seats.find(
            (seat) => seat.bookingPassenger.id === passenger.id,
          );

          return `
            <tr>
              <td>${escapeHtml(passenger.firstName)} ${escapeHtml(passenger.lastName)}</td>
              <td>${escapeHtml(passenger.type)}</td>
              <td>${escapeHtml(assignedSeat?.seatNumber ?? "—")}</td>
            </tr>
          `;
        }).join("");

        const origin = flight.originAirport?.code ?? "—";
        const destination = flight.destinationAirport?.code ?? "—";

        exportHost = document.createElement("div");

        Object.assign(exportHost.style, {
          position: "fixed",
          top: "0",
          left: "-10000px",
          width: "794px",
          boxSizing: "border-box",
          background: "#ffffff",
          color: "#172033",
          fontFamily: "Arial, Helvetica, sans-serif",
          zIndex: "-1",
          pointerEvents: "none",
        });

        exportHost.innerHTML = `
          <div style="padding:42px;background:#ffffff;box-sizing:border-box;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #173b68;padding-bottom:22px;">
              <div>
                <div style="font-size:34px;font-weight:800;color:#173b68;letter-spacing:2px;">SKYOPS</div>
                <div style="font-size:15px;color:#65748b;margin-top:5px;">
                  ${tr ? "ELEKTRONİK YOLCU BİLETİ" : "ELECTRONIC PASSENGER TICKET"}
                </div>
              </div>
              <div style="text-align:center;">
                <img src="${qrDataUrl}" alt="Booking reference QR code" style="width:125px;height:125px;" />
                <div style="font-size:11px;color:#65748b;margin-top:5px;">
                  ${tr ? "Rezervasyon QR kodu" : "Booking QR code"}
                </div>
              </div>
            </div>

            <div style="margin-top:25px;padding:20px;background:#f0f5fb;border-radius:12px;">
              <div style="font-size:12px;color:#65748b;">
                ${tr ? "REZERVASYON KODU" : "BOOKING REFERENCE"}
              </div>
              <div style="font-size:24px;font-weight:800;color:#173b68;margin-top:7px;">
                ${escapeHtml(booking.bookingReference)}
              </div>
              <div style="font-size:12px;color:#24834b;margin-top:8px;font-weight:700;">
                ${tr ? "REZERVASYON ONAYLANDI" : "BOOKING CONFIRMED"}
              </div>
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:30px;">
              <div style="font-size:28px;font-weight:800;">${escapeHtml(origin)}</div>
              <div style="font-size:25px;color:#4384c5;">✈</div>
              <div style="font-size:28px;font-weight:800;">${escapeHtml(destination)}</div>
            </div>

            <div style="display:flex;justify-content:space-between;margin-top:8px;color:#65748b;font-size:12px;">
              <span>${escapeHtml(flight.originAirport?.name ?? "")}</span>
              <span>${escapeHtml(flight.destinationAirport?.name ?? "")}</span>
            </div>

            <div style="margin-top:27px;border:1px solid #dce3ec;border-radius:10px;overflow:hidden;">
              <div style="background:#173b68;color:#ffffff;padding:13px 17px;font-weight:700;">
                ${tr ? "UÇUŞ BİLGİLERİ" : "FLIGHT INFORMATION"}
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:20px;">
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Uçuş numarası" : "Flight number"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(flight.flightNo)}</div>
                </div>
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Kabin sınıfı" : "Cabin class"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(bookingFlight.cabinClass)}</div>
                </div>
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Uçuş tarihi" : "Flight date"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(formatDate(flight.departureDate))}</div>
                </div>
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Kalkış saati" : "Departure time"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(flight.departureTime)}</div>
                </div>
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Kapı" : "Gate"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(flight.gate ?? "—")}</div>
                </div>
                <div>
                  <div style="font-size:11px;color:#65748b;">${tr ? "Uçuş ücreti" : "Flight fare"}</div>
                  <div style="font-size:17px;font-weight:700;margin-top:5px;">${escapeHtml(formatAmount(bookingFlight.fareAmount, booking.currency))}</div>
                </div>
              </div>
            </div>

            <div style="margin-top:28px;">
              <div style="font-size:16px;font-weight:700;margin-bottom:12px;">
                ${tr ? "YOLCU VE KOLTUK BİLGİLERİ" : "PASSENGER AND SEAT DETAILS"}
              </div>
              <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead>
                  <tr style="background:#edf2f8;text-align:left;">
                    <th style="padding:12px;border-bottom:1px solid #dce3ec;">${tr ? "Yolcu adı" : "Passenger name"}</th>
                    <th style="padding:12px;border-bottom:1px solid #dce3ec;">${tr ? "Tip" : "Type"}</th>
                    <th style="padding:12px;border-bottom:1px solid #dce3ec;">${tr ? "Koltuk" : "Seat"}</th>
                  </tr>
                </thead>
                <tbody>
                  ${passengerRows}
                </tbody>
              </table>
            </div>

            <div style="margin-top:28px;padding:18px;background:#f0f5fb;border-radius:10px;display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-size:11px;color:#65748b;">${tr ? "TOPLAM REZERVASYON TUTARI" : "TOTAL BOOKING AMOUNT"}</div>
                <div style="font-size:23px;font-weight:800;color:#173b68;margin-top:5px;">
                  ${escapeHtml(formatAmount(booking.totalAmount, booking.currency))}
                </div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:11px;color:#65748b;">${tr ? "ÖDEME DURUMU" : "PAYMENT STATUS"}</div>
                <div style="font-size:14px;font-weight:800;color:#24834b;margin-top:5px;">
                  CONFIRMED
                </div>
              </div>
            </div>

            <div style="border-top:1px solid #dce3ec;margin-top:30px;padding-top:17px;font-size:11px;color:#65748b;line-height:1.6;">
              ${tr
                ? "Bu belge elektronik biletinizdir. Havalimanında geçerli kimlik belgenizle birlikte ibraz ediniz. QR kodu rezervasyon referansınızı içerir."
                : "This document is your electronic ticket. Present it with a valid identification document at the airport. The QR code contains your booking reference."}
              <div style="margin-top:12px;font-weight:700;">SKYOPS AIRLINE MANAGEMENT SYSTEM</div>
            </div>
          </div>
        `;

        document.body.appendChild(exportHost);

        await document.fonts.ready;

        const qrImage = exportHost.querySelector("img");

        if (qrImage) {
          await qrImage.decode();
        }

        const canvas = await html2canvas(exportHost, {
          scale: 2,
          backgroundColor: "#ffffff",
          logging: false,
          useCORS: true,
          scrollX: 0,
          scrollY: 0,
        });

        const imageData = canvas.toDataURL("image/png");

        if (flightIndex > 0) {
          pdf.addPage();
        }

        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 10;

        const availableWidth = pageWidth - margin * 2;
        const availableHeight = pageHeight - margin * 2;

        const scale = Math.min(
          availableWidth / canvas.width,
          availableHeight / canvas.height,
        );

        const imageWidth = canvas.width * scale;
        const imageHeight = canvas.height * scale;

        pdf.addImage(
          imageData,
          "PNG",
          (pageWidth - imageWidth) / 2,
          margin,
          imageWidth,
          imageHeight,
        );

        exportHost.remove();
        exportHost = null;
      }

      pdf.save(`SkyOps-Ticket-${booking.bookingReference}.pdf`);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : tr
            ? "PDF bileti oluşturulamadı."
            : "Could not generate the PDF ticket.",
      );
    } finally {
      exportHost?.remove();
      setDownloadingBookingId(null);
    }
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
                {booking.status === "CONFIRMED" && (
                  <div className="mt-4 pt-3 border-top">
                    {pdfError && (
                      <div className="alert alert-danger" role="alert">
                        {pdfError}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={downloadingBookingId !== null}
                      onClick={() => void handleDownloadPDF(booking)}
                    >
                      {downloadingBookingId === booking.id ? (
                        <>
                          <i className="fas fa-spinner fa-spin me-2" />
                          {tr ? "PDF hazırlanıyor..." : "Generating PDF..."}
                        </>
                      ) : (
                        <>
                          <i className="fas fa-file-pdf me-2" />
                          {tr ? "PDF Bilet İndir" : "Download PDF Ticket"}
                        </>
                      )}
                    </button>
                  </div>
                )}

                {(booking.status === "PENDING" ||
                  booking.status === "CONFIRMED") && (
                  <div className="mt-3 pt-3 border-top">
                    {cancelError?.bookingId === booking.id && (
                      <div className="alert alert-danger" role="alert">
                        {cancelError.message}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn-outline-danger"
                      disabled={cancellingBookingId !== null}
                      onClick={() => {
  setCancelError(null);
  setBookingToCancel(booking);
}}
                    >
                      {cancellingBookingId === booking.id ? (
                        <>
                          <i className="fas fa-spinner fa-spin me-2" />
                          {tr ? "İptal ediliyor..." : "Cancelling..."}
                        </>
                      ) : (
                        <>
                          <i className="fas fa-times-circle me-2" />
                          {tr
                            ? "Rezervasyonu İptal Et"
                            : "Cancel Booking"}
                        </>
                      )}
                    </button>

                    {booking.status === "CONFIRMED" && (
                      <p className="text-muted small mt-2 mb-0">
                        {tr
                          ? "İptal işleminde otomatik para iadesi yapılmaz."
                          : "No automatic refund will be issued upon cancellation."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {bookingToCancel && (
  <div
    className="modal d-block"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cancel-booking-modal-title"
    tabIndex={-1}
    style={{ backgroundColor: "rgba(0, 0, 0, 0.55)" }}
    onClick={(event) => {
      if (
        event.target === event.currentTarget &&
        cancellingBookingId === null
      ) {
        setBookingToCancel(null);
      }
    }}
  >
    <div className="modal-dialog modal-dialog-centered">
      <div className="modal-content shadow">
        <div className="modal-header">
          <h5
            className="modal-title"
            id="cancel-booking-modal-title"
          >
            {tr ? "Rezervasyon iptali" : "Cancel Booking"}
          </h5>

          <button
            type="button"
            className="btn-close"
            aria-label="Close"
            disabled={cancellingBookingId !== null}
            onClick={() => setBookingToCancel(null)}
          />
        </div>

        <div className="modal-body">
          <p>
            {tr
              ? `${bookingToCancel.bookingReference} numaralı rezervasyonu iptal etmek istediğinizden emin misiniz?`
              : `Are you sure you want to cancel booking ${bookingToCancel.bookingReference}?`}
          </p>

          <div className="alert alert-warning mb-0">
            {tr
              ? "Rezervasyon iptal edilecek ve koltuklar serbest bırakılacaktır. Otomatik para iadesi yapılmaz."
              : "The booking will be cancelled and its seats released. No automatic refund will be issued."}
          </div>

          {cancelError?.bookingId === bookingToCancel.id && (
            <div className="alert alert-danger mt-3 mb-0" role="alert">
              {cancelError.message}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={cancellingBookingId !== null}
            onClick={() => setBookingToCancel(null)}
          >
            {tr ? "Vazgeç" : "Go Back"}
          </button>

          <button
            type="button"
            className="btn btn-danger"
            disabled={cancellingBookingId !== null}
            onClick={() =>
              void handleCancelBooking(bookingToCancel)
            }
          >
            {cancellingBookingId === bookingToCancel.id ? (
              <>
                <i className="fas fa-spinner fa-spin me-2" />
                {tr ? "İptal ediliyor..." : "Cancelling..."}
              </>
            ) : (
              <>
                <i className="fas fa-times-circle me-2" />
                {tr ? "Evet, iptal et" : "Yes, cancel booking"}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  </div>
)}
    </section>
  );
}

export default PassengerBookingsView;
