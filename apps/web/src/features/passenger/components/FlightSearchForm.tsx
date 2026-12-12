import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import flatpickr from "flatpickr";
import { Turkish } from "flatpickr/dist/l10n/tr.js";

import AirportAutocomplete from "./AirportAutocomplete";

import type {
  PassengerAirportOption,
  PassengerFlightSearchParams,
} from "../passenger.types";

import "./FlightSearchForm.css";
import "flatpickr/dist/flatpickr.min.css";

type FlatpickrInstance = Extract<
  ReturnType<typeof flatpickr>,
  { selectedDates: Date[] }
>;

type PassengerLanguage = "tr" | "en";
type TripType = "oneway" | "roundtrip";
type CabinClass = "economy" | "business" | "first";

interface FilterSuggestion {
  value: string;
  type: "city" | "country";
}

interface FlightSearchFormProps {
  airports: PassengerAirportOption[];
  language: PassengerLanguage;
  isSearching: boolean;
  onSearch: (params: PassengerFlightSearchParams) => Promise<void>;
}

function FlightSearchForm({
  airports,
  language,
  isSearching,
  onSearch,
}: FlightSearchFormProps) {
  const [tripType, setTripType] = useState<TripType>("oneway");

  const [originAirportId, setOriginAirportId] = useState("");
  const [destinationAirportId, setDestinationAirportId] = useState("");

  const [departureDate, setDepartureDate] = useState("");
  const [returnDate, setReturnDate] = useState("");

  const [cabinClass, setCabinClass] = useState<CabinClass>("economy");
  const [isCabinDropdownOpen, setIsCabinDropdownOpen] = useState(false);

  const [filterQuery, setFilterQuery] = useState("");
  const [selectedFilter, setSelectedFilter] =
    useState<FilterSuggestion | null>(null);
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);

  const [validationError, setValidationError] = useState("");

  const departureInputRef = useRef<HTMLInputElement>(null);
  const returnInputRef = useRef<HTMLInputElement>(null);

  const departureDateRef = useRef(departureDate);
  const returnDateRef = useRef(returnDate);

  useEffect(() => {
  departureDateRef.current = departureDate;
  returnDateRef.current = returnDate;
}, [departureDate, returnDate]);

  const tr = language === "tr";

  const cabinClasses: {
    value: CabinClass;
    label: string;
    icon: string;
  }[] = [
    {
      value: "economy",
      label: tr ? "Ekonomi" : "Economy",
      icon: "fa-chair",
    },
    {
      value: "business",
      label: "Business",
      icon: "fa-chair",
    },
    {
      value: "first",
      label: "First Class",
      icon: "fa-chair",
    },
  ];

  const selectedCabin = cabinClasses.find(
    (item) => item.value === cabinClass,
  ) ?? cabinClasses[0];

  const filterSuggestions = useMemo(() => {
    const term = filterQuery.trim().toLocaleLowerCase(
      tr ? "tr-TR" : "en-US",
    );

    if (!term) return [];

    const suggestions: FilterSuggestion[] = [];
    const seen = new Set<string>();

    for (const airport of airports) {
      const cityName = airport.city.name;
      const countryName = airport.city.country.name;

      if (
        cityName.toLocaleLowerCase(tr ? "tr-TR" : "en-US").includes(term)
      ) {
        const key = `city:${cityName}`;

        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ value: cityName, type: "city" });
        }
      }

      if (
        countryName.toLocaleLowerCase(tr ? "tr-TR" : "en-US").includes(term)
      ) {
        const key = `country:${countryName}`;

        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push({ value: countryName, type: "country" });
        }
      }
    }

    return suggestions;
  }, [airports, filterQuery, tr]);

  const originAirports = useMemo(() => {
    if (!selectedFilter) return airports;

    return airports.filter((airport) => {
      if (selectedFilter.type === "city") {
        return airport.city.name === selectedFilter.value;
      }

      return airport.city.country.name === selectedFilter.value;
    });
  }, [airports, selectedFilter]);

  useEffect(() => {
    if (!departureInputRef.current) return;

    const maxFlightDate = new Date();
    maxFlightDate.setDate(maxFlightDate.getDate() + 330);

    let returnPicker: FlatpickrInstance | null = null;

    const departurePicker = flatpickr(departureInputRef.current, {
      locale: tr ? Turkish : "default",
      altInput: true,
      altInputClass: "form-control border-0 fw-medium px-1",
      altFormat: "d.m.Y",
      dateFormat: "Y-m-d",
      defaultDate: departureDate || "today",
      minDate: "today",
      maxDate: maxFlightDate,
      disableMobile: true,

      onReady: (_dates, dateString) => {
        if (dateString) setDepartureDate(dateString);
      },

      onChange: (_dates, dateString) => {
        setDepartureDate(dateString);
        setValidationError("");

        if (returnPicker) {
          returnPicker.set("minDate", dateString || "today");

          const selectedReturn = returnPicker.selectedDates[0];

          if (selectedReturn && dateString) {
            const returnIso = returnPicker.formatDate(
              selectedReturn,
              "Y-m-d",
            );

            if (returnIso < dateString) {
              returnPicker.clear();
            }
          }
        }
      },
    });

    if (tripType === "roundtrip" && returnInputRef.current) {
      returnPicker = flatpickr(returnInputRef.current, {
        locale: tr ? Turkish : "default",
        altInput: true,
        altInputClass: "form-control border-0 fw-medium px-1",
        altFormat: "d.m.Y",
        dateFormat: "Y-m-d",
        minDate: departureDate || "today",
        maxDate: maxFlightDate,
        defaultDate: returnDate || undefined,
        disableMobile: true,

        onChange: (_dates, dateString) => {
          setReturnDate(dateString);
          setValidationError("");
        },
      });
    }

    return () => {
      departurePicker.destroy();
      returnPicker?.destroy();
    };
  }, [tr, tripType, departureDate, returnDate]);

  function selectFilter(item: FilterSuggestion) {
    setSelectedFilter(item);
    setFilterQuery(item.value);
    setOriginAirportId("");
    setIsFilterDropdownOpen(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError("");

    if (!originAirportId || !destinationAirportId) {
      setValidationError(
        tr
          ? "Lütfen listeden geçerli bir kalkış ve varış noktası seçiniz."
          : "Please select valid departure and arrival airports from the list.",
      );
      return;
    }

    const origin = airports.find(
      (airport) => airport.id === originAirportId,
    );

    const destination = airports.find(
      (airport) => airport.id === destinationAirportId,
    );

    if (!origin || !destination) {
      setValidationError(
        tr ? "Seçilen havalimanı bulunamadı." : "Selected airport not found.",
      );
      return;
    }

    if (origin.city.id === destination.city.id) {
      setValidationError(
        tr
          ? "Kalkış ve varış noktası aynı şehirde olamaz."
          : "Departure and arrival airports cannot be in the same city.",
      );
      return;
    }

    if (!departureDate) {
      setValidationError(
        tr ? "Lütfen gidiş tarihini seçiniz." : "Please select a departure date.",
      );
      return;
    }

    if (tripType === "roundtrip" && !returnDate) {
      setValidationError(
        tr ? "Lütfen dönüş tarihini seçiniz." : "Please select a return date.",
      );
      return;
    }

    if (tripType === "roundtrip" && returnDate < departureDate) {
      setValidationError(
        tr
          ? "Dönüş tarihi gidiş tarihinden önce olamaz."
          : "Return date cannot be before departure date.",
      );
      return;
    }

    const params: PassengerFlightSearchParams = {
      originAirportId,
      destinationAirportId,
      departureDate,
      ...(tripType === "roundtrip" ? { returnDate } : {}),
    };

    try {
      await onSearch(params);
    } catch {
      setValidationError(
        tr
          ? "Uçuş araması sırasında bir hata oluştu."
          : "An error occurred while searching for flights.",
      );
    }
  }

  return (
    <form id="flightSearchForm" onSubmit={(event) => void handleSubmit(event)}>
      {/* ORIGINAL OPTIONAL CITY / COUNTRY FILTER */}
      <div
        className="row mb-4 passenger-global-filter-row"
        onBlur={(event) => {
          if (
            !event.currentTarget.contains(
              event.relatedTarget as Node | null,
            )
          ) {
            setIsFilterDropdownOpen(false);
          }
        }}
      >
        <div className="col-12">
          <label
            className="form-label text-primary"
            htmlFor="globalFilterInput"
          >
            <i className="fas fa-globe-americas me-1" />
            {tr ? "Arama Daraltma (Opsiyonel)" : "Narrow Search (Optional)"}
          </label>

          <div className="autocomplete-wrapper">
            <input
              type="text"
              id="globalFilterInput"
              className="form-control border rounded shadow-sm"
              placeholder={
                tr
                  ? "Hangi şehir veya ülkeye uçmak istiyorsunuz? (Örn: İstanbul, Muğla...)"
                  : "Which city or country do you want to fly to?"
              }
              value={filterQuery}
              autoComplete="off"
              aria-expanded={isFilterDropdownOpen}
              aria-controls="globalDropdown"
              onFocus={() => setIsFilterDropdownOpen(true)}
              onChange={(event) => {
                setFilterQuery(event.target.value);
                setSelectedFilter(null);
                setOriginAirportId("");
                setIsFilterDropdownOpen(true);
              }}
            />

            <ul
              id="globalDropdown"
              className="custom-dropdown"
              style={{
                display: isFilterDropdownOpen && filterQuery.trim()
                  ? "block"
                  : "none",
              }}
            >
              {filterSuggestions.length > 0 ? (
                filterSuggestions.map((item) => (
                  <li
                    key={`${item.type}-${item.value}`}
                    role="option"
                    aria-selected={selectedFilter?.value === item.value}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectFilter(item)}
                  >
                    <i
                      className={`fas ${
                        item.type === "city" ? "fa-city" : "fa-globe-americas"
                      } me-2 text-muted`}
                    />
                    {item.value}
                  </li>
                ))
              ) : (
                <li className="text-muted">
                  <i className="fas fa-search-minus me-2" />
                  {tr ? "Sonuç bulunamadı" : "No results found"}
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* ORIGINAL TRIP TYPE BUTTON GROUP */}
      <div className="row mb-3">
        <div className="col-12">
          <div className="btn-group shadow-sm" role="group">
            <input
              type="radio"
              className="btn-check"
              name="tripType"
              id="oneWay"
              value="oneway"
              checked={tripType === "oneway"}
              onChange={() => {
                setTripType("oneway");
                setReturnDate("");
                setValidationError("");
              }}
            />

            <label className="btn btn-outline-primary" htmlFor="oneWay">
              <i className="fas fa-arrow-right me-2" />
              {tr ? "Tek Yön" : "One Way"}
            </label>

            <input
              type="radio"
              className="btn-check"
              name="tripType"
              id="roundTrip"
              value="roundtrip"
              checked={tripType === "roundtrip"}
              onChange={() => {
                setTripType("roundtrip");
                setValidationError("");
              }}
            />

            <label className="btn btn-outline-primary" htmlFor="roundTrip">
              <i className="fas fa-exchange-alt me-2" />
              {tr ? "Gidiş-Dönüş" : "Round Trip"}
            </label>
          </div>
        </div>
      </div>

      {/* ORIGINAL HORIZONTAL BOOTSTRAP FORM ROW */}
      <div className="row g-2 align-items-end passenger-search-fields">
        <div className="col autocomplete-wrapper">
          <AirportAutocomplete
            id="searchOriginText"
            label={tr ? "Nereden" : "From"}
            placeholder={tr ? "Kalkış Seç" : "Select Departure"}
            airports={originAirports}
            value={originAirportId}
            language={language}
            onChange={setOriginAirportId}
          />
        </div>

        <div className="col autocomplete-wrapper">
          <AirportAutocomplete
            id="searchDestText"
            label={tr ? "Nereye" : "To"}
            placeholder={tr ? "Varış Seç" : "Select Arrival"}
            airports={airports}
            value={destinationAirportId}
            language={language}
            onChange={setDestinationAirportId}
          />
        </div>

        <div className="col passenger-date-column">
          <label className="form-label" htmlFor="searchDate">
            {tr ? "Gidiş Tarihi" : "Departure Date"}
          </label>

          <div className="input-group border rounded bg-white">
            <span className="input-group-text">
              <i className="fas fa-calendar-alt" />
            </span>

            <input
              ref={departureInputRef}
              type="text"
              className="form-control border-0 fw-medium px-1"
              id="searchDate"
              placeholder={tr ? "Tarih" : "Date"}
              readOnly
            />
          </div>
        </div>

        {tripType === "roundtrip" && (
          <div className="col passenger-date-column" id="returnDateContainer">
            <label className="form-label" htmlFor="returnDate">
              {tr ? "Dönüş Tarihi" : "Return Date"}
            </label>

            <div className="input-group border rounded bg-white">
              <span className="input-group-text text-primary">
                <i className="fas fa-calendar-check" />
              </span>

              <input
                ref={returnInputRef}
                type="text"
                className="form-control border-0 fw-medium px-1"
                id="returnDate"
                placeholder={tr ? "Tarih" : "Date"}
                readOnly
              />
            </div>
          </div>
        )}

        {/* ORIGINAL CABIN CLASS AUTOCOMPLETE */}
        <div
          className="col autocomplete-wrapper passenger-cabin-column"
          id="searchClassAutocompleteWrapper"
          onBlur={(event) => {
            if (
              !event.currentTarget.contains(
                event.relatedTarget as Node | null,
              )
            ) {
              setIsCabinDropdownOpen(false);
            }
          }}
        >
          <label className="form-label" htmlFor="searchClassText">
            {tr ? "Sınıf" : "Class"}
          </label>

          <div className="input-group border rounded bg-white">
            <span className="input-group-text">
              <i className="fas fa-chair" />
            </span>

            <input
              type="text"
              className="form-control border-0 fw-medium px-1"
              id="searchClassText"
              value={selectedCabin.label}
              autoComplete="off"
              readOnly
              onClick={() =>
                setIsCabinDropdownOpen((current) => !current)
              }
              aria-expanded={isCabinDropdownOpen}
              aria-controls="searchClassDropdown"
            />
          </div>

          <ul
            className="custom-dropdown"
            id="searchClassDropdown"
            style={{ display: isCabinDropdownOpen ? "block" : "none" }}
          >
            {cabinClasses.map((item) => (
              <li
                key={item.value}
                role="option"
                aria-selected={cabinClass === item.value}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setCabinClass(item.value);
                  setIsCabinDropdownOpen(false);
                }}
              >
                <i className={`fas ${item.icon} me-2 text-muted`} />
                <b>{item.label}</b>
              </li>
            ))}
          </ul>
        </div>

        <div className="col-auto flex-grow-1 passenger-search-button-column">
          <button
            type="submit"
            className="btn btn-search"
            id="btnSubmitSearch"
            disabled={isSearching}
          >
            <i className="fas fa-search me-2" />
            {isSearching
              ? tr ? "Aranıyor..." : "Searching..."
              : tr ? "Bul" : "Search"}
          </button>
        </div>
      </div>

      {validationError && (
        <div className="alert alert-danger mt-3 mb-0" role="alert">
          <i className="fas fa-exclamation-circle me-2" />
          {validationError}
        </div>
      )}
    </form>
  );
}

export default FlightSearchForm;