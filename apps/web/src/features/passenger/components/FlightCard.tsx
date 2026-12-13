import type { PassengerFlight } from "../passenger.types";
import "./FlightCard.css";

interface FlightCardProps {
  flight: PassengerFlight;
  language: "tr" | "en";
  onSelect: () => void;
}

function formatDate(
  value: string,
  language: "tr" | "en",
): string {
  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) return value;

  return new Intl.DateTimeFormat(
    language === "tr" ? "tr-TR" : "en-US",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
    },
  ).format(new Date(year, month - 1, day));
}

function calculateArrival(
  departureTime: string,
  durationMinutes: number | null,
): string {
  if (durationMinutes === null || durationMinutes < 0) {
    return "--:--";
  }

  const [hours, minutes] = departureTime.split(":").map(Number);

  if (
    hours === undefined ||
    minutes === undefined ||
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes)
  ) {
    return "--:--";
  }

  const totalMinutes = hours * 60 + minutes + durationMinutes;
  const arrivalHours = Math.floor(totalMinutes / 60) % 24;
  const arrivalMinutes = totalMinutes % 60;

  return `${String(arrivalHours).padStart(2, "0")}:${String(arrivalMinutes).padStart(2, "0")}`;
}

function formatDuration(
  durationMinutes: number | null,
  language: "tr" | "en",
): string {
  if (durationMinutes === null) {
    return language === "tr" ? "Süre belirtilmemiş" : "Duration unavailable";
  }

  const hours = Math.floor(durationMinutes / 60);
  const minutes = durationMinutes % 60;

  return language === "tr"
    ? `${hours > 0 ? `${hours} sa ` : ""}${minutes} dk`
    : `${hours > 0 ? `${hours}h ` : ""}${minutes}m`;
}

function FlightCard({
  flight,
  language,
  onSelect,
}: FlightCardProps) {
  const tr = language === "tr";

  const departureAirport = flight.originAirport;
  const arrivalAirport = flight.destinationAirport;

  const statusLabel =
    flight.status === "DELAYED"
      ? tr ? "Gecikmeli" : "Delayed"
      : tr ? "Planlandı" : "Scheduled";

  const arrivalTime = calculateArrival(
    flight.departureTime,
    flight.durationMinutes,
  );

  const airlineName = flight.airline?.name ?? "SkyOps Airlines";

  return (
    <article className="passenger-flight-card">
      <div className="passenger-flight-airline">
        <div className="passenger-flight-brand-icon">
          <i className="fa-solid fa-plane" aria-hidden="true" />
        </div>

        <div>
          <strong>{airlineName}</strong>
          <small>{flight.flightNo}</small>
        </div>

        <span
          className={`passenger-flight-status ${flight.status.toLowerCase()}`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="passenger-flight-journey">
        <div className="passenger-flight-point">
          <strong>{flight.departureTime}</strong>
          <b>{departureAirport?.code ?? "—"}</b>
          <small>{departureAirport?.city.name ?? "—"}</small>
        </div>

        <div className="passenger-flight-route">
          <small>{formatDuration(flight.durationMinutes, language)}</small>
          <div className="passenger-flight-route-line">
            <span />
            <i className="fa-solid fa-plane" aria-hidden="true" />
            <span />
          </div>
          <small>{tr ? "Direkt uçuş" : "Direct flight"}</small>
        </div>

        <div className="passenger-flight-point passenger-flight-arrival">
          <strong>{arrivalTime}</strong>
          <b>{arrivalAirport?.code ?? "—"}</b>
          <small>{arrivalAirport?.city.name ?? "—"}</small>
        </div>
      </div>

<div className="passenger-flight-footer">
  <span>
    <i className="fa-regular fa-calendar" aria-hidden="true" />
    {formatDate(flight.departureDate, language)}
  </span>

  <button
    type="button"
    className="passenger-flight-select-button"
    onClick={onSelect}
  >
    {tr ? "Uçuşu Seç" : "Select Flight"}
    <i className="fa-solid fa-arrow-right" aria-hidden="true" />
  </button>
</div>
    </article>
  );
}

export default FlightCard;