import { useMemo, useState } from "react";

import type { KeyboardEvent } from "react";

import type { PassengerAirportOption } from "../passenger.types";

import "./AirportAutocomplete.css";

interface AirportAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  airports: PassengerAirportOption[];
  value: string;
  language: "tr" | "en";
  onChange: (airportId: string) => void;
}

const CITY_TRANSLATIONS: Record<string, string> = {
  "İstanbul": "Istanbul",
  "İzmir": "Izmir",
  "Muğla": "Mugla",
  "Londra": "London",
  "Münih": "Munich",
  "Roma": "Rome",
  "Pekin": "Beijing",
};

const COUNTRY_TRANSLATIONS: Record<string, string> = {
  "Türkiye": "Turkey",
  "İngiltere": "United Kingdom",
  "Fransa": "France",
  "Almanya": "Germany",
  "Hollanda": "Netherlands",
  "İtalya": "Italy",
  "Amerika": "USA",
  "Güney Kore": "South Korea",
  "Çin": "China",
};

function AirportAutocomplete({
  id,
  label,
  placeholder,
  airports,
  value,
  language,
  onChange,
}: AirportAutocompleteProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const tr = language === "tr";

  const selectedAirport = airports.find(
    (airport) => airport.id === value,
  );

  function getAirportDisplayName(airport: PassengerAirportOption) {
    return language === "en"
      ? airport.name.replace("Havalimanı", "Airport")
      : airport.name;
  }

  function getCityDisplayName(airport: PassengerAirportOption) {
    return language === "en"
      ? CITY_TRANSLATIONS[airport.city.name] ?? airport.city.name
      : airport.city.name;
  }

  function getCountryDisplayName(airport: PassengerAirportOption) {
    return language === "en"
      ? COUNTRY_TRANSLATIONS[airport.city.country.name] ??
          airport.city.country.name
      : airport.city.country.name;
  }

  const inputValue = selectedAirport
    ? `${selectedAirport.code} - ${getAirportDisplayName(selectedAirport)}`
    : query;

  const filteredAirports = useMemo(() => {
    const searchTerms = query
      .trim()
      .toLocaleLowerCase(tr ? "tr-TR" : "en-US")
      .split(/[\s-]+/)
      .filter(Boolean);

    return airports.filter((airport) => {
      if (searchTerms.length === 0) return true;

      const searchableText = [
        airport.code,
        airport.name,
        airport.city.name,
        airport.city.country.name,
      ]
        .join(" ")
        .toLocaleLowerCase(tr ? "tr-TR" : "en-US");

      return searchTerms.every((term) => searchableText.includes(term));
    });
  }, [airports, query, tr]);

  function selectAirport(airport: PassengerAirportOption) {
    setQuery("");
    onChange(airport.id);
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((current) =>
        Math.min(current + 1, filteredAirports.length - 1),
      );
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => Math.max(current - 1, 0));
    }

    if (event.key === "Enter" && isOpen) {
      event.preventDefault();

      if (activeIndex >= 0 && filteredAirports[activeIndex]) {
        selectAirport(filteredAirports[activeIndex]);
      }
    }

    if (event.key === "Escape") {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  const icon =
    id === "searchOriginText"
      ? "fa-plane-departure"
      : "fa-plane-arrival";

  return (
    <div
      className="passenger-airport-autocomplete"
      onBlur={(event) => {
        if (
          !event.currentTarget.contains(
            event.relatedTarget as Node | null,
          )
        ) {
          setIsOpen(false);
          setActiveIndex(-1);
        }
      }}
    >
      <label className="form-label" htmlFor={id}>
        {label}
      </label>

      <div className="input-group border rounded bg-white">
        <span className="input-group-text">
          <i className={`fas ${icon}`} aria-hidden="true" />
        </span>

        <input
          id={id}
          type="text"
          className="form-control border-0 fw-medium px-1"
          value={inputValue}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={`${id}-dropdown`}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(-1);
            setIsOpen(true);

            if (value) onChange("");
          }}
        />
      </div>

      <ul
        id={`${id}-dropdown`}
        className="custom-dropdown"
        role="listbox"
        style={{ display: isOpen ? "block" : "none" }}
      >
        {filteredAirports.length > 0 ? (
          filteredAirports.map((airport, index) => (
            <li
              key={airport.id}
              role="option"
              aria-selected={airport.id === value}
              className={activeIndex === index ? "active" : ""}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectAirport(airport)}
            >
              <b>{airport.code}</b>
              {" - "}
              {getAirportDisplayName(airport)}

              <small className="text-muted ms-auto">
                ({getCityDisplayName(airport)},{" "}
                {getCountryDisplayName(airport)})
              </small>
            </li>
          ))
        ) : (
          <li className="text-muted">
            <i className="fas fa-plane-slash me-2" />
            {tr ? "Nokta Bulunamadı" : "Location Not Found"}
          </li>
        )}
      </ul>
    </div>
  );
}

export default AirportAutocomplete;