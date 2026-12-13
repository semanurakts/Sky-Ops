import type {
  PassengerFlight,
  PassengerFlightSearchResponse,
} from "../passenger.types";
import FlightCard from "./FlightCard";
import "./FlightResults.css";

interface FlightResultsProps {
  results: PassengerFlightSearchResponse;
  language: "tr" | "en";
  isRoundTrip: boolean;
  onSelectFlight: (flight: PassengerFlight) => void;
}

function FlightResults({
  results,
  language,
  isRoundTrip,
  onSelectFlight,
}: FlightResultsProps) {
  const tr = language === "tr";

  function renderFlightGroup(
    title: string,
    flights: PassengerFlightSearchResponse["outboundFlights"],
    emptyMessage: string,
  ) {
    return (
      <section className="passenger-results-group">
        <div className="passenger-results-heading">
          <h2>
            <i className="fa-solid fa-plane-departure" aria-hidden="true" />
            {title}
          </h2>

          <span>
            {flights.length} {tr ? "uçuş" : "flights"}
          </span>
        </div>

        {flights.length > 0 ? (
          flights.map((flight) => (
<FlightCard
  key={flight.id}
  flight={flight}
  language={language}
  onSelect={() => onSelectFlight(flight)}
/>
          ))
        ) : (
          <div className="passenger-results-empty">
            <i className="fa-solid fa-plane-slash" aria-hidden="true" />
            <p>{emptyMessage}</p>
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="passenger-results">
      {renderFlightGroup(
        tr ? "Gidiş uçuşları" : "Outbound flights",
        results.outboundFlights,
        tr
          ? "Seçtiğiniz tarihte uygun gidiş uçuşu bulunamadı."
          : "No outbound flights were found for the selected date.",
      )}

      {isRoundTrip &&
        renderFlightGroup(
          tr ? "Dönüş uçuşları" : "Return flights",
          results.returnFlights,
          tr
            ? "Seçtiğiniz tarihte uygun dönüş uçuşu bulunamadı."
            : "No return flights were found for the selected date.",
        )}
    </div>
  );
}

export default FlightResults;