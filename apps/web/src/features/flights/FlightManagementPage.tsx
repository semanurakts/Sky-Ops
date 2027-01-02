import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type { DashboardLanguage } from "../dashboard/components/DashboardSidebar";
import { useAuth } from "../auth/useAuth";
import flatpickr from "flatpickr";
import { Turkish } from "flatpickr/dist/l10n/tr.js";
import "flatpickr/dist/flatpickr.min.css";
import "./FlightManagementPage.css";

type FlightStatus =
  | "SCHEDULED"
  | "BOARDING"
  | "DEPARTED"
  | "ARRIVED"
  | "DELAYED"
  | "CANCELLED";

type OperationFilter = "all" | "active" | "completed";

type FlightPaginationItem = number | string;

function getFlightPaginationItems(page: number, totalPages: number): FlightPaginationItem[] {
  if (totalPages <= 1) return [];

  let startPage = Math.max(1, page - 7);
  let endPage = Math.min(totalPages, startPage + 14);

  if (endPage - startPage < 14) {
    startPage = Math.max(1, endPage - 14);
  }

  const items: FlightPaginationItem[] = [];

  if (startPage > 1) {
    items.push(1);
    if (startPage > 2) items.push("ellipsis-left");
  }

  for (let current = startPage; current <= endPage; current++) {
    items.push(current);
  }

  if (endPage < totalPages) {
    if (endPage < totalPages - 1) items.push("ellipsis-right");
    items.push(totalPages);
  }

  return items;
}

interface AirportOption {
  id: string;
  code: string;
  name: string;
  city: {
    name: string;
  };
}

interface AirlineOption {
  id: string;
  code: string;
  name: string;
}

interface PersonnelOption {
  id: string;
  name: string;
  role: string;
  status: string;
  fatiguePoint: number;
  currentAirportId: string | null;
  currentLocation: string | null;
  currentAirport: {
    code: string;
    name: string;
  } | null;
}

type PersonnelAvailabilityStatus =
  | "AVAILABLE"
  | "BUSY"
  | "LOCATION_MISMATCH"
  | "LOCATION_UNKNOWN";

interface PersonnelAvailabilityOption extends PersonnelOption {
  availabilityStatus: PersonnelAvailabilityStatus;
  fatigueWarning: boolean;
}

interface PersonnelAvailabilityResponse {
  pilots: PersonnelAvailabilityOption[];
  cabinCrew: PersonnelAvailabilityOption[];
}

interface RouteDurationOption {
  originAirportId: string;
  destinationAirportId: string;
  durationMinutes: number;
}

interface FlightOptions {
  airlines: AirlineOption[];
  airports: AirportOption[];
  pilots: PersonnelOption[];
  cabinCrew: PersonnelOption[];
  routeDurations: RouteDurationOption[];
}

interface FlightRow {
  id: string;
  flightNo: string;
  route: string;
  departureDate: string;
  departureTime: string;
  gate: string | null;
  status: FlightStatus;
  airlineId: string;
  originAirportId: string;
  destinationAirportId: string;
  pilotId: string | null;
  airlineName: string | null;
  airlineCode: string | null;
  originAirport: {
    code: string;
    name: string;
  } | null;
  destinationAirport: {
    code: string;
    name: string;
  } | null;
  pilot: {
    id: string;
    name: string;
  } | null;
  crewCount: number;
}

interface FlightDetails extends FlightRow {
  crew: Array<{
    id: string;
    name: string;
    role: string;
  }>;
}

interface FlightSummary {
  totalFlights: number;
  onTimeFlights: number;
  cancelledOrDelayedFlights: number;
}

interface FlightListResponse {
  summary: FlightSummary;
  flights: FlightRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrevious: boolean;
  };
}

interface FlightFormState {
  airlineId: string;
  flightNumber: string;
  originAirportId: string;
  destinationAirportId: string;
  departureDate: string;
  departureTime: string;
  gate: string;
  pilotId: string;
  crewIds: string[];
  status: FlightStatus | "";
  fatigueApprovalReason: string;
}

interface ApiError {
  error?: {
    code?: string;
    message?: string;
  };
}

const PAGE_SIZE = 10;

const STATUSES: FlightStatus[] = [
  "SCHEDULED",
  "BOARDING",
  "DEPARTED",
  "ARRIVED",
  "DELAYED",
  "CANCELLED",
];

const STATUS_TRANSITIONS: Record<FlightStatus, FlightStatus[]> = {
  SCHEDULED: ["DELAYED", "BOARDING", "CANCELLED"],
  DELAYED: ["SCHEDULED", "BOARDING", "CANCELLED"],
  BOARDING: ["DEPARTED"],
  DEPARTED: ["ARRIVED"],
  ARRIVED: [],
  CANCELLED: [],
};

function getLocalDate(daysFromToday = 1): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function createEmptyForm(): FlightFormState {
  return {
    airlineId: "",
    flightNumber: "",
    originAirportId: "",
    destinationAirportId: "",
    departureDate: getLocalDate(),
    departureTime: "",
    gate: "",
    pilotId: "",
    crewIds: [],
    status: "",
    fatigueApprovalReason: "",
  };
}

function formatGateInput(value: string): string {
  const upper = value.toUpperCase();
  const letter = upper.match(/[A-Z]/)?.[0] ?? "";

  if (!letter) return "";

  const digits = upper.replace(/[^0-9]/g, "").slice(0, 2);

  // 00 geçerli değil; kullanıcı ikinci rakamı düzeltebilsin.
  if (digits === "00") {
    return `${letter}-0`;
  }

  return digits ? `${letter}-${digits}` : letter;
}

function normalizeGateNumber(value: string): string {
  const match = /^([A-Z])-(\d{1,2})$/.exec(value.trim().toUpperCase());

  if (!match) return "";

  const number = Number(match[2]);

  if (number < 1 || number > 99) return "";

  return `${match[1]}-${String(number).padStart(2, "0")}`;
}

function formatFlightNumber(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    return "";
  }

  if (!/^\d{1,4}$/.test(trimmed)) {
    return "";
  }

  return String(Math.max(1, Number(trimmed))).padStart(4, "0");
}

function stepFlightNumber(
  value: string,
  direction: 1 | -1,
): string {
  const current = /^\d{1,4}$/.test(value)
    ? Number(value)
    : 0;

  const next = Math.min(
    9999,
    Math.max(1, current + direction),
  );

  return String(next).padStart(4, "0");
}

function formatTimeInput(value: string): string {
  let digits = value.replace(/\D/g, "").slice(0, 4);

  if (!digits) return "";

  // 3-9 ile başlayan tek haneli saatleri 03-09 şeklinde tamamla.
  if (digits.length === 1 && Number(digits) > 2) {
    digits = `0${digits}`;
  }

  // Saat 23'ü geçemez.
  if (digits.length >= 2 && Number(digits.slice(0, 2)) > 23) {
    digits = digits.slice(0, 1);
  }

  // Dakikanın ilk hanesi 0-5 olmalı.
  if (digits.length >= 3 && Number(digits[2]) > 5) {
    digits = digits.slice(0, 2);
  }

  if (digits.length <= 1) return digits;

  return digits.length === 2
    ? `${digits}:`
    : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

async function flightApi<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const result: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const error = result as ApiError | null;

    throw new Error(
      error?.error?.message ??
        `Request failed with status ${response.status}`,
    );
  }

  return result as T;
}

function getStatusLabel(
  status: FlightStatus,
  language: DashboardLanguage,
): string {
  const labels: Record<FlightStatus, { tr: string; en: string }> = {
    SCHEDULED: {
      tr: "Planlandı",
      en: "Scheduled",
    },
    BOARDING: {
      tr: "Yolcu Alımı",
      en: "Boarding",
    },
    DEPARTED: {
      tr: "Havalandı",
      en: "Departed",
    },
    ARRIVED: {
      tr: "İndi",
      en: "Arrived",
    },
    DELAYED: {
      tr: "Gecikmeli",
      en: "Delayed",
    },
    CANCELLED: {
      tr: "İptal",
      en: "Cancelled",
    },
  };

  return labels[status][language];
}

function formatFlightDate(
  value: string,
  language: DashboardLanguage,
): string {
  const date = new Date(`${value}T12:00:00Z`);

  return new Intl.DateTimeFormat(
    language === "tr" ? "tr-TR" : "en-GB",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    },
  ).format(date);
}

function getPersonnelAvailabilityLabel(
  status: PersonnelAvailabilityStatus,
  isTurkish: boolean,
): string {
  const labels = {
    AVAILABLE: isTurkish ? "Uygun" : "Available",
    BUSY: isTurkish ? "Meşgul" : "Busy",
    LOCATION_MISMATCH: isTurkish
      ? "Konum uyuşmuyor"
      : "Location mismatch",
    LOCATION_UNKNOWN: isTurkish
      ? "Konum bilinmiyor"
      : "Location unknown",
  };

  return labels[status];
}

type AutocompleteOption = {
  id: string;
  label: string;
  searchText?: string;
  detail?: string;
  disabled?: boolean;
};

function AutocompleteField({
  value,
  options,
  placeholder,
  ariaLabel,
  noResultsText,
  locale,
  onChange,
  required = false,
  disabled = false,
}: {
  value: string;
  options: AutocompleteOption[];
  placeholder: string;
  ariaLabel: string;
  noResultsText: string;
  locale: "tr" | "en";
  onChange: (id: string) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selectedLabel =
    options.find((option) => option.id === value)?.label ?? "";

    useEffect(() => {
    const input = wrapperRef.current?.querySelector("input");

    // Do not overwrite text while the user is actively editing the field.
    if (input && document.activeElement === input) {
      return;
    }

    setQuery(selectedLabel);
    setIsOpen(false);
    setActiveIndex(-1);
  }, [value, selectedLabel]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const localeCode = locale === "tr" ? "tr-TR" : "en-US";
  const searchTerm = query.trim().toLocaleLowerCase(localeCode);

const filteredOptions = options.filter((option) => {
  const searchableText =
    `${option.label} ${option.searchText ?? ""}`.toLocaleLowerCase(
      localeCode,
    );

  return searchableText.includes(searchTerm);
});

const selectableOptionIndexes = filteredOptions.reduce<number[]>(
  (indexes, option, index) => {
    if (!option.disabled) {
      indexes.push(index);
    }
    return indexes;
  },
  [],
);

const moveActiveIndex = (direction: 1 | -1) => {
  setActiveIndex((current) => {
    if (selectableOptionIndexes.length === 0) {
      return -1;
    }

    const currentPosition = selectableOptionIndexes.indexOf(current);

    const nextPosition =
      currentPosition === -1
        ? direction === 1
          ? 0
          : selectableOptionIndexes.length - 1
        : (
            currentPosition +
            direction +
            selectableOptionIndexes.length
          ) % selectableOptionIndexes.length;

    return selectableOptionIndexes[nextPosition];
  });
};

const selectOption = (option: AutocompleteOption) => {
  if (option.disabled) return;

  setQuery(option.label);
  onChange(option.id);
  setIsOpen(false);
  setActiveIndex(-1);
};

  return (
    <div className="flight-autocomplete" ref={wrapperRef}>
      <input
        type="text"
        className="flight-autocomplete-input"
        value={query}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-required={required}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-expanded={isOpen && !disabled}
        aria-controls={listId}
        aria-activedescendant={
          activeIndex >= 0
            ? `${listId}-option-${activeIndex}`
            : undefined
        }
        autoComplete="off"
        required={required}
        disabled={disabled}
        onChange={(event) => {
          setQuery(event.target.value);
          onChange("");
          setIsOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => {
          if (!disabled) {
            setIsOpen(true);
          }
        }}
        onKeyDown={(event) => {
if (event.key === "ArrowDown") {
  event.preventDefault();
  setIsOpen(true);
  moveActiveIndex(1);
} else if (event.key === "ArrowUp") {
  event.preventDefault();
  setIsOpen(true);
  moveActiveIndex(-1);
} else if (event.key === "Enter" && isOpen) {
            event.preventDefault();

            if (activeIndex >= 0 && filteredOptions[activeIndex]) {
              selectOption(filteredOptions[activeIndex]);
            }
          } else if (event.key === "Escape") {
            setIsOpen(false);
            setActiveIndex(-1);
          }
        }}
      />

      {isOpen && !disabled && (
        <div
          id={listId}
          className="flight-autocomplete-dropdown"
          role="listbox"
          aria-label={ariaLabel}
        >
          {filteredOptions.length > 0 ? (
            filteredOptions.map((option, index) => (
              <button
                key={option.id}
                id={`${listId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                disabled={option.disabled}
                className={
                  activeIndex === index
                    ? "flight-autocomplete-option is-active"
                    : "flight-autocomplete-option"
                }
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => {
  if (!option.disabled) {
    setActiveIndex(index);
  }
}}
                onClick={() => selectOption(option)}
              >
                <span>{option.label}</span>
                {option.detail && (
                  <small>{option.detail}</small>
                )}
              </button>
            ))
          ) : (
            <div
              className="flight-autocomplete-empty"
              role="status"
            >
              {noResultsText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function FlightStatusSelect({
  value,
  options,
  language,
  placeholder,
  labelledBy,
  onChange,
}: {
  value: FlightStatus | "";
  options: FlightStatus[];
  language: DashboardLanguage;
  placeholder: string;
  labelledBy: string;
  onChange: (status: FlightStatus) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const openMenu = () => {
    const selectedIndex = value ? options.indexOf(value) : -1;

    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setIsOpen(true);
  };

  const closeMenu = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const selectStatus = (status: FlightStatus) => {
    onChange(status);
    closeMenu();
    triggerRef.current?.focus();
  };

  return (
    <div
      className="flight-autocomplete flight-status-select"
      ref={wrapperRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className={[
          "flight-autocomplete-input",
          "flight-status-select-trigger",
          value ? "" : "is-placeholder",
          isOpen ? "is-open" : "",
        ].filter(Boolean).join(" ")}
        aria-label={placeholder}
        aria-labelledby={labelledBy}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-activedescendant={
          isOpen && activeIndex >= 0
            ? `${listId}-option-${activeIndex}`
            : undefined
        }
        aria-required="true"
        onClick={() => {
          if (isOpen) {
            closeMenu();
          } else {
            openMenu();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();

            if (!isOpen) {
              openMenu();
              return;
            }

            setActiveIndex((current) =>
              current >= options.length - 1 ? 0 : current + 1,
            );
          } else if (event.key === "ArrowUp") {
            event.preventDefault();

            if (!isOpen) {
              openMenu();
              return;
            }

            setActiveIndex((current) =>
              current <= 0 ? options.length - 1 : current - 1,
            );
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();

            if (!isOpen) {
              openMenu();
            } else if (activeIndex >= 0 && options[activeIndex]) {
              selectStatus(options[activeIndex]);
            }
          } else if (event.key === "Escape" && isOpen) {
            event.preventDefault();
            closeMenu();
          } else if (event.key === "Tab" && isOpen) {
            closeMenu();
          }
        }}
      >
        <span>
          {value
            ? getStatusLabel(value, language)
            : placeholder}
        </span>

        <span
          className="flight-status-select-chevron"
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={listId}
          className="flight-autocomplete-dropdown"
          role="listbox"
          aria-labelledby={labelledBy}
        >
          {options.map((status, index) => (
            <button
              key={status}
              id={`${listId}-option-${index}`}
              type="button"
              role="option"
              aria-selected={value === status}
              className={[
                "flight-autocomplete-option",
                activeIndex === index ? "is-active" : "",
                value === status ? "is-selected" : "",
              ].filter(Boolean).join(" ")}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => selectStatus(status)}
            >
              {getStatusLabel(status, language)}

              {value === status && (
                <span aria-hidden="true">✓</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FlightManagementPage({
  language,
}: {
  language: DashboardLanguage;
}) {
  const tr = language === "tr";
const { user } = useAuth();

const canApproveHighFatigue =
  user?.role === "SYSTEM_ADMIN" ||
  user?.role === "OPERATIONS_ADMIN";
  const [clock, setClock] = useState({
  today: "",
  hours: 0,
  minutes: 0,
  timestamp: 0,
});

useEffect(() => {
  const updateClock = () => {
    const current = new Date();

    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, "0");
    const day = String(current.getDate()).padStart(2, "0");

    setClock({
      today: `${year}-${month}-${day}`,
      hours: current.getHours(),
      minutes: current.getMinutes(),
      timestamp: current.getTime(),
    });
  };

  const initialUpdate = window.setTimeout(updateClock, 0);
  const interval = window.setInterval(updateClock, 60_000);

  return () => {
    window.clearTimeout(initialUpdate);
    window.clearInterval(interval);
  };
}, []);

  const [options, setOptions] = useState<FlightOptions | null>(null);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");

  const [flights, setFlights] = useState<FlightRow[]>([]);

  const [summary, setSummary] = useState<FlightSummary>({
    totalFlights: 0,
    onTimeFlights: 0,
    cancelledOrDelayedFlights: 0,
  });

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [operation, setOperation] =
    useState<OperationFilter>("all");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  const [refreshKey, setRefreshKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
const [editingId, setEditingId] = useState<string | null>(null);
const [editingFlightStatus, setEditingFlightStatus] =
  useState<FlightStatus | null>(null);

const [flightDetailsEditable, setFlightDetailsEditable] =
  useState(true);

const [editingFlightRecord, setEditingFlightRecord] =
  useState<FlightDetails | null>(null);

const [form, setForm] = useState<FlightFormState>(createEmptyForm());
const [personnelAvailability, setPersonnelAvailability] =
  useState<PersonnelAvailabilityResponse | null>(null);
const [personnelAvailabilityLoading, setPersonnelAvailabilityLoading] =
  useState(false);
const [personnelAvailabilityError, setPersonnelAvailabilityError] =
  useState("");
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [selectedTimeHour, setSelectedTimeHour] = useState<string | null>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);
  const datePickerRef = useRef<ReturnType<typeof flatpickr> | null>(null);

  // Initialize the flight date picker.
useEffect(() => {
  if (!formOpen || !dateInputRef.current) return;

  const input = dateInputRef.current;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const maxPlanDate = new Date(today);
  maxPlanDate.setDate(maxPlanDate.getDate() + 60);

  // Accept only valid DDMMYYYY digit sequences.
  const getValidDateDigits = (value: string): string => {
    const source = value.replace(/\D/g, "").slice(0, 8);
    let accepted = "";

    for (const digit of source) {
      const candidate = accepted + digit;

      if (candidate.length === 1 && Number(candidate) > 3) break;

      if (candidate.length === 2) {
        const day = Number(candidate);
        if (day < 1 || day > 31) break;
      }

      if (candidate.length === 3 && Number(candidate[2]) > 1) {
        break;
      }

      if (candidate.length === 4) {
        const month = Number(candidate.slice(2, 4));
        if (month < 1 || month > 12) break;
      }

      accepted = candidate;
    }

    return accepted;
  };

  const formatDateDigits = (digits: string): string => {
    if (digits.length <= 2) return digits;

    if (digits.length <= 4) {
      return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    }

    return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
  };

  const picker = flatpickr(input, {
    locale: language === "tr" ? Turkish : "default",
    altInput: false,
    allowInput: true,
    clickOpens: false,
    dateFormat: language === "tr" ? "d.m.Y" : "Y-m-d",
    minDate: today,
    maxDate: maxPlanDate,
    disableMobile: true,

    onReady: (_dates, _dateString, instance) => {
      instance.calendarContainer.classList.add("flight-date-calendar");
    },

    onChange: (selectedDates) => {
      const selectedDate = selectedDates[0];
      if (!selectedDate) return;

      input.setCustomValidity("");

      const year = selectedDate.getFullYear();
      const month = String(selectedDate.getMonth() + 1).padStart(2, "0");
      const day = String(selectedDate.getDate()).padStart(2, "0");

      setForm((current) => ({
        ...current,
        departureDate: `${year}-${month}-${day}`,
      }));
    },
  });

  datePickerRef.current = picker;

  // Automatically insert dots while typing in Turkish.
  const handleDateInput = () => {
    input.setCustomValidity("");

    if (language !== "tr") {
      setForm((current) => ({ ...current, departureDate: "" }));
      return;
    }

    const rawValue = input.value;
    const cursorPosition = input.selectionStart ?? rawValue.length;

    const digitsBeforeCursor = getValidDateDigits(
      rawValue.slice(0, cursorPosition),
    ).length;

    const digits = getValidDateDigits(rawValue);
    const formatted = formatDateDigits(digits);

    input.value = formatted;

    const separatorCount =
      (digitsBeforeCursor > 2 ? 1 : 0) +
      (digitsBeforeCursor > 4 ? 1 : 0);

    const nextCursor = Math.min(
      formatted.length,
      digitsBeforeCursor + separatorCount,
    );

    input.setSelectionRange(nextCursor, nextCursor);

    // Do not submit an old date while the user is editing.
    setForm((current) => ({
      ...current,
      departureDate: "",
    }));
  };

  // Validate the complete date when the user leaves the field.
  const handleDateBlur = (event: FocusEvent) => {
    const rawValue = input.value.trim();

    if (!rawValue) {
      input.setCustomValidity("");
      setForm((current) => ({ ...current, departureDate: "" }));
      return;
    }

    let day: number;
    let month: number;
    let year: number;

    if (language === "tr") {
      const digits = getValidDateDigits(rawValue);

      if (digits.length !== 8) {
        event.stopImmediatePropagation();
        input.setCustomValidity(
          "Tarihi GG.AA.YYYY biçiminde eksiksiz girin.",
        );
        setForm((current) => ({ ...current, departureDate: "" }));
        input.reportValidity();
        return;
      }

      day = Number(digits.slice(0, 2));
      month = Number(digits.slice(2, 4));
      year = Number(digits.slice(4, 8));
    } else {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawValue);

      if (!match) {
        event.stopImmediatePropagation();
        input.setCustomValidity("Enter the date in YYYY-MM-DD format.");
        setForm((current) => ({ ...current, departureDate: "" }));
        input.reportValidity();
        return;
      }

      year = Number(match[1]);
      month = Number(match[2]);
      day = Number(match[3]);
    }

    const selectedDate = new Date(year, month - 1, day);

    const isRealDate =
      selectedDate.getFullYear() === year &&
      selectedDate.getMonth() === month - 1 &&
      selectedDate.getDate() === day;

    const isWithinRange =
      selectedDate >= today && selectedDate <= maxPlanDate;

    if (!isRealDate || !isWithinRange) {
      event.stopImmediatePropagation();

      input.setCustomValidity(
        language === "tr"
          ? "Geçerli bir tarih girin. Bugünden itibaren en fazla 60 gün seçebilirsiniz."
          : "Enter a valid date within the next 60 days.",
      );

      setForm((current) => ({ ...current, departureDate: "" }));
      input.reportValidity();
      return;
    }

event.stopImmediatePropagation();
input.setCustomValidity("");

const normalizedDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

setForm((current) => ({
  ...current,
  departureDate: normalizedDate,
}));

// Update the calendar without relying on its onChange callback.
picker.setDate(selectedDate, false);
  };

  input.addEventListener("input", handleDateInput);
  input.addEventListener("blur", handleDateBlur, true);

  if (form.departureDate) {
    picker.setDate(form.departureDate.slice(0, 10), false, "Y-m-d");
  }

  return () => {
    input.removeEventListener("input", handleDateInput);
    input.removeEventListener("blur", handleDateBlur, true);

    picker.destroy();
    datePickerRef.current = null;
  };
}, [formOpen, language]);

  const [formSaving, setFormSaving] = useState(false);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState("");

  const [pendingAction, setPendingAction] = useState<{
  kind: "delete" | "cancel";
  flight: FlightRow;
  fromForm?: boolean;
  formData?: FlightFormState;
  originalStatus?: FlightStatus;
} | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [notice, setNotice] = useState("");

  const copy = {
    title: tr ? "Uçuş Yönetimi" : "Flight Management",

    all: tr ? "Tümü" : "All",
    active: tr ? "Aktif / Yaklaşan" : "Active / Upcoming",
    completed: tr ? "Tamamlanan" : "Completed",

    status: tr ? "Tüm Durumlar" : "All Statuses",

    flight: tr ? "Uçuş No" : "Flight No",
    route: tr ? "Rota" : "Route",
    date: tr ? "Tarih / Saat" : "Date / Time",
    gate: tr ? "Kapı" : "Gate",
    pilot: tr ? "Pilot" : "Pilot",
    actions: tr ? "İşlemler" : "Actions",

    noFlights: tr ? "Uçuş bulunamadı." : "No flights found.",
    loading: tr ? "Uçuşlar yükleniyor..." : "Loading flights...",

    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",
    page: tr ? "Sayfa" : "Page",
    of: tr ? "/" : "of",
    total: tr ? "uçuş" : "flights",

    createTitle: tr ? "Uçuş Planla" : "Plan Flight",
    editTitle: tr ? "Uçuşu Düzenle" : "Edit Flight",

    flightNumber: tr ? "Sefer numarası" : "Flight number",
    selectAirline: tr ? "Havayolu seçin" : "Select airline",
    origin: tr ? "Kalkış havalimanı" : "Origin airport",
    destination: tr ? "Varış havalimanı" : "Destination airport",
    departureDate: tr ? "Uçuş tarihi" : "Flight date",
    departureTime: tr ? "Uçuş saati" : "Flight time",
    gateNumber: tr ? "Kapı numarası" : "Gate number",
    selectPilot: tr ? "Sorumlu pilot" : "Select pilot",

    selectCrew: tr
      ? "Kabin ekibi (En az 2 - En fazla 8)"
      : "Cabin crew (Min. 2 - Max. 8)",

    crewHint: tr
      ? "Birden fazla personel seçmek için Ctrl tuşunu kullanın."
      : "Hold Ctrl to select multiple crew members.",

    save: tr ? "Kaydı Tamamla" : "Complete Registration",
    update: tr ? "Değişiklikleri Kaydet" : "Save Changes",
    cancel: tr ? "İptal" : "Cancel",
    saving: tr ? "Kaydediliyor..." : "Saving...",
    close: tr ? "Kapat" : "Close",

    edit: tr ? "Düzenle" : "Edit",
    changeStatus: tr ? "Durum" : "Status",

    optionsLoading: tr
      ? "Seçenekler yükleniyor..."
      : "Loading options...",

    crewCount: tr ? "seçili" : "selected",

    emptyRoute: tr
      ? "Bu kalkış noktası için tanımlı rota yok."
      : "No route is configured for this origin.",

    required: tr
      ? "Lütfen zorunlu alanları doldurun."
      : "Please complete all required fields.",

    crewValidation: tr
      ? "Kabin ekibi 2 ile 8 kişi arasında olmalıdır."
      : "Cabin crew must contain between 2 and 8 people.",

    saved: tr
      ? "Uçuş başarıyla kaydedildi."
      : "Flight saved successfully.",

    statusSaved: tr
      ? "Uçuş durumu güncellendi."
      : "Flight status updated.",

    cancelConfirmation: tr
      ? "Bu uçuşu iptal etmek istediğinize emin misiniz?"
      : "Are you sure you want to cancel this flight?",

    noCrew: tr
      ? "Kabin personeli bulunamadı."
      : "No cabin crew available.",
    deleteTitle: tr ? "Uçuşu Sil" : "Delete Flight",
    deleteConfirmation: tr ? "Bu uçuşu kalıcı olarak silmek istediğinize emin misiniz?" : "Are you sure you want to permanently delete this flight?",
    cancelTitle: tr ? "Uçuşu İptal Et" : "Cancel Flight",
    cancelFlight: tr ? "Uçuşu İptal Et" : "Cancel Flight",
    delete: tr ? "Sil" : "Delete",
    processing: tr ? "İşleniyor..." : "Processing...",
    deleted: tr ? "Uçuş başarıyla silindi." : "Flight deleted successfully.",
    locked: tr ? "Bu uçuş artık düzenlenemez veya silinemez." : "This flight can no longer be edited or deleted.",
  };

  // Load form options once.
  useEffect(() => {
    const controller = new AbortController();

    async function loadOptions() {
      setOptionsLoading(true);
      setOptionsError("");

      try {
        const data = await flightApi<FlightOptions>(
          "/flights/options",
          {
            signal: controller.signal,
          },
        );

        setOptions(data);
      } catch (error) {
        if (!controller.signal.aborted) {
          setOptionsError(
            error instanceof Error ? error.message : "Unknown error",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setOptionsLoading(false);
        }
      }
    }

    void loadOptions();

    return () => controller.abort();
  }, []);

  // Check personnel availability whenever flight details change.
useEffect(() => {
  const controller = new AbortController();

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(form.departureDate);
  const isValidTime = /^\d{2}:\d{2}$/.test(form.departureTime);

  if (
    !formOpen ||
    !form.originAirportId ||
    !form.destinationAirportId ||
    !isValidDate ||
    !isValidTime
  ) {
    setPersonnelAvailability(null);
    setPersonnelAvailabilityLoading(false);
    setPersonnelAvailabilityError("");

    return () => controller.abort();
  }

  setPersonnelAvailability(null);
  setPersonnelAvailabilityLoading(true);
  setPersonnelAvailabilityError("");

  const timeout = window.setTimeout(() => {
    async function loadPersonnelAvailability() {
      try {
        const data = await flightApi<PersonnelAvailabilityResponse>(
          "/flights/personnel-availability",
          {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({
              originAirportId: form.originAirportId,
              destinationAirportId: form.destinationAirportId,
              departureDate: form.departureDate,
              departureTime: form.departureTime,
              ...(editingId ? { excludeFlightId: editingId } : {}),
            }),
          },
        );

        if (!controller.signal.aborted) {
          setPersonnelAvailability(data);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setPersonnelAvailability(null);
          setPersonnelAvailabilityError(
            error instanceof Error ? error.message : "Unknown error",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setPersonnelAvailabilityLoading(false);
        }
      }
    }

    void loadPersonnelAvailability();
  }, 250);

  return () => {
    window.clearTimeout(timeout);
    controller.abort();
  };
}, [
  formOpen,
  form.originAirportId,
  form.destinationAirportId,
  form.departureDate,
  form.departureTime,
  editingId,
]);

  // Load and filter flights.
  useEffect(() => {
    const controller = new AbortController();

    const timeout = window.setTimeout(() => {
      async function loadFlights() {
        setLoading(true);
        setListError("");

        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(PAGE_SIZE),
          operation,
        });

        if (search.trim()) {
          params.set("search", search.trim());
        }

        if (statusFilter) {
          params.set("status", statusFilter);
        }

        try {
          const data = await flightApi<FlightListResponse>(
            `/flights?${params.toString()}`,
            {
              signal: controller.signal,
            },
          );

          if (!controller.signal.aborted) {
            setFlights(data.flights);
            setSummary(data.summary);
            setTotalPages(data.pagination.totalPages);
          }
        } catch (error) {
          if (!controller.signal.aborted) {
            setFlights([]);
            setTotalPages(0);

            setListError(
              error instanceof Error ? error.message : "Unknown error",
            );
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      }

      void loadFlights();
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    page,
    operation,
    search,
    statusFilter,
    refreshKey,
  ]);

  function refreshFlights() {
    setRefreshKey((current) => current + 1);
  }

  function updateForm<K extends keyof FlightFormState>(
    field: K,
    value: FlightFormState[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

function openCreateForm() {
  setEditingId(null);
  setEditingFlightRecord(null);
  setEditingFlightStatus(null);
  setFlightDetailsEditable(true);
  setForm(createEmptyForm());
  setFormError("");
  setFormOpen(true);
}

  async function openEditForm(flightId: string) {
    setFormLoading(true);
    setFormError("");

    try {
      const flight = await flightApi<FlightDetails>(
        `/flights/${encodeURIComponent(flightId)}`,
      );

      setEditingId(flight.id);
      setEditingFlightRecord(flight);
      const flightDeparture = new Date(
  flight.departureDate.slice(0, 10) + "T" + flight.departureTime + ":00",
).getTime();

const canEditDetails =
  ["SCHEDULED", "DELAYED"].includes(flight.status) &&
  Number.isFinite(flightDeparture) &&
  clock.timestamp > 0 &&
  flightDeparture > clock.timestamp;

setEditingFlightStatus(flight.status);
setFlightDetailsEditable(canEditDetails);

      setForm({
        airlineId: flight.airlineId,
        flightNumber: formatFlightNumber(
  flight.flightNo.split("-").slice(1).join("-"),
),
        originAirportId: flight.originAirportId,
        destinationAirportId: flight.destinationAirportId,
        departureDate: flight.departureDate,
        departureTime: flight.departureTime,
        gate: flight.gate ?? "",
        pilotId: flight.pilotId ?? "",
        crewIds: flight.crew.map((person) => person.id),
        status: flight.status,
        fatigueApprovalReason: "",
      });

      setFormOpen(true);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : "Unknown error",
      );
    } finally {
      setFormLoading(false);
    }
  }

async function handleFormSubmit(
  event: FormEvent<HTMLFormElement>,
) {
  event.preventDefault();
  setFormError("");

  const isCreating = !editingId;
  const shouldSaveDetails = isCreating || flightDetailsEditable;
  const selectedHighFatiguePersonnel = [
  ...(personnelAvailability?.pilots.filter(
    (person) =>
      person.id === form.pilotId && person.fatigueWarning,
  ) ?? []),
  ...(personnelAvailability?.cabinCrew.filter(
    (person) =>
      form.crewIds.includes(person.id) && person.fatigueWarning,
  ) ?? []),
];

if (shouldSaveDetails && selectedHighFatiguePersonnel.length > 0) {
  if (!canApproveHighFatigue) {
    setFormError(
      tr
        ? "Yüksek yorgunluklu personel atamak için yönetici onayı gerekir."
        : "Manager approval is required to assign high-fatigue personnel.",
    );
    return;
  }

  if (!form.fatigueApprovalReason.trim()) {
    setFormError(
      tr
        ? "Yüksek yorgunluklu personel için onay gerekçesi zorunludur."
        : "An approval reason is required for high-fatigue personnel.",
    );
    return;
  }
}

  const normalizedFlightNumber = shouldSaveDetails
    ? formatFlightNumber(form.flightNumber)
    : "";

  const normalizedGate = shouldSaveDetails
    ? normalizeGateNumber(form.gate)
    : "";
if (shouldSaveDetails) {
const missingRequiredFields = [
  !form.airlineId && (tr ? "Havayolu" : "Airline"),
  !normalizedFlightNumber &&
    (tr ? "Sefer No (1-4 rakam)" : "Flight number (1-4 digits)"),
  !form.originAirportId &&
    (tr ? "Kalkış havalimanı" : "Departure airport"),
  !form.destinationAirportId &&
    (tr ? "Varış havalimanı" : "Arrival airport"),
  !form.departureDate && (tr ? "Uçuş tarihi" : "Departure date"),
  !form.departureTime && (tr ? "Uçuş saati" : "Departure time"),
  !form.gate.trim() && (tr ? "Kapı No" : "Gate number"),
  !form.pilotId && (tr ? "Sorumlu pilot" : "Responsible pilot"),
].filter((field): field is string => Boolean(field));

if (missingRequiredFields.length > 0) {
  setFormError(
    tr
      ? `Eksik veya geçersiz alan: ${missingRequiredFields.join(", ")}`
      : `Missing or invalid field: ${missingRequiredFields.join(", ")}`,
  );
  return;
}

    if (!normalizedGate) {
      setFormError(
        tr
          ? "Kapı numarası A-01 biçiminde olmalı ve 01–99 arasında olmalıdır."
          : "Gate number must use the format A-01 with a number from 01 to 99.",
      );
      return;
    }

    if (form.crewIds.length < 2 || form.crewIds.length > 8) {
      setFormError(copy.crewValidation);
      return;
    }
  }

  if (isCreating) {
    if (!["SCHEDULED", "DELAYED"].includes(form.status)) {
      setFormError(
        tr
          ? "Yeni uçuş yalnızca Planlandı veya Gecikmeli durumunda oluşturulabilir."
          : "A new flight can only start as Scheduled or Delayed.",
      );
      return;
    }
  } else {
    if (!editingFlightStatus || !editingFlightRecord) {
      setFormError(
        tr ? "Uçuş kaydı bulunamadı." : "Flight record could not be found.",
      );
      return;
    }

    const allowedTransitions =
      STATUS_TRANSITIONS[editingFlightStatus] ?? [];

if (
  form.status !== editingFlightStatus &&
  (form.status === "" || !allowedTransitions.includes(form.status))
) {
      setFormError(
        tr
          ? "Seçilen durum geçişine izin verilmiyor."
          : "The selected status transition is not allowed.",
      );
      return;
    }

    if (!shouldSaveDetails && form.status === editingFlightStatus) {
      setFormError(
        tr
          ? "Devam etmek için yeni bir uçuş durumu seçin."
          : "Select a new flight status to continue.",
      );
      return;
    }

    if (form.status === "CANCELLED") {
      setPendingAction({
        kind: "cancel",
        flight: editingFlightRecord,
        fromForm: true,
        formData: shouldSaveDetails ? form : undefined,
        originalStatus: editingFlightStatus,
      });
      return;
    }
  }

  setFormSaving(true);

  try {
    if (isCreating) {
      await flightApi("/flights", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          flightNumber: normalizedFlightNumber,
          gate: normalizedGate,
        }),
      });
    } else {
      if (shouldSaveDetails) {
        await flightApi(
          `/flights/${encodeURIComponent(editingId)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              ...form,
              status: editingFlightStatus,
              flightNumber: normalizedFlightNumber,
              gate: normalizedGate,
            }),
          },
        );
      }

      if (form.status !== editingFlightStatus) {
        await flightApi(
          `/flights/${encodeURIComponent(editingId)}/status`,
          {
            method: "PATCH",
            body: JSON.stringify({
              status: form.status,
            }),
          },
        );
      }
    }

    const statusChanged =
      !isCreating && form.status !== editingFlightStatus;

    setFormOpen(false);
    setEditingId(null);
    setEditingFlightRecord(null);
    setEditingFlightStatus(null);
    setFlightDetailsEditable(true);
    setForm(createEmptyForm());
    setNotice(statusChanged ? copy.statusSaved : copy.saved);
    setPage(1);
    refreshFlights();
  } catch (error) {
    setFormError(
      error instanceof Error ? error.message : "Unknown error",
    );
  } finally {
    setFormSaving(false);
  }
}

async function confirmPendingAction() {
  if (!pendingAction || actionBusy) return;

  const action = pendingAction;
  setActionBusy(true);
  setListError("");

  try {
    if (action.kind === "delete") {
      await flightApi(
        `/flights/${encodeURIComponent(action.flight.id)}`,
        {
          method: "DELETE",
        },
      );
    } else {
if (action.fromForm && action.formData) {
  const formData = action.formData;

  if (!formData) {
    throw new Error("Flight form data is missing.");
  }

  if (!action.originalStatus) {
    throw new Error("Original flight status is missing.");
  }

  await flightApi(
    `/flights/${encodeURIComponent(action.flight.id)}`,
    {
      method: "PUT",
      body: JSON.stringify({
        ...formData,
        status: action.originalStatus,
        flightNumber: formatFlightNumber(formData.flightNumber),
        gate: normalizeGateNumber(formData.gate),
      }),
    },
  );
}

      await flightApi(
        `/flights/${encodeURIComponent(action.flight.id)}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "CANCELLED" }),
        },
      );
    }

    setPendingAction(null);

    if (action.fromForm) {
      setFormOpen(false);
      setEditingId(null);
      setEditingFlightStatus(null);
      setEditingFlightRecord(null);
      setFlightDetailsEditable(true);
      setForm(createEmptyForm());
      setNotice(copy.statusSaved);
      setPage(1);
    } else {
      setNotice(
        action.kind === "delete" ? copy.deleted : copy.statusSaved,
      );
    }

    if (
      action.kind === "delete" &&
      flights.length === 1 &&
      page > 1
    ) {
      setPage((current) => Math.max(1, current - 1));
    } else {
      refreshFlights();
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error";

    if (action.fromForm && action.formData) {
      setPendingAction(null);
      setFormError(message);
    } else {
      setListError(message);
    }
  } finally {
    setActionBusy(false);
  }
}
const availableDestinations =
  options?.airports.filter((airport) =>
    options.routeDurations.some(
      (route) =>
        route.originAirportId === form.originAirportId &&
        route.destinationAirportId === airport.id,
    ),
  ) ?? [];

const availableCrew = personnelAvailability?.cabinCrew ?? [];
const availablePilots = personnelAvailability?.pilots ?? [];
const selectedHighFatiguePersonnel = [
  ...availablePilots.filter(
    (person) =>
      person.id === form.pilotId && person.fatigueWarning,
  ),
  ...availableCrew.filter(
    (person) =>
      form.crewIds.includes(person.id) && person.fatigueWarning,
  ),
];
const todayDate = clock.today;
const isDepartureToday =
  todayDate !== "" && form.departureDate === todayDate;

  return (
    <section className="flight-management">

      {notice && (
        <div className="flight-notice" role="status">
          <span>{notice}</span>

          <button
            type="button"
            aria-label={copy.close}
            onClick={() => setNotice("")}
          >
            ×
          </button>
        </div>
      )}

      {optionsError && (
        <div className="flight-error" role="alert">
          {optionsError}
        </div>
      )}

      {optionsLoading && (
        <div className="flight-loading">
          {copy.optionsLoading}
        </div>
      )}

      {/* KPI cards */}
      <div className="flight-summary-row">
        <div className="flight-summary-card">
          <div>
            <span>
              {tr ? "Toplam Aktif Uçuş" : "Total Active Flights"}
            </span>
            <strong>{summary.totalFlights}</strong>
          </div>

          <div
            className="flight-summary-icon"
            aria-hidden="true"
          >
            <i className="fa-solid fa-plane-departure" />
          </div>
        </div>

        <div className="flight-summary-card">
          <div>
            <span>{tr ? "Zamanında" : "On Time"}</span>
            <strong>{summary.onTimeFlights}</strong>
          </div>

          <div
            className="flight-summary-icon"
            aria-hidden="true"
          >
            <i className="fa-solid fa-check-circle" />
          </div>
        </div>

        <div className="flight-summary-card">
          <div>
            <span>
              {tr ? "İptal / Gecikme" : "Cancelled / Delayed"}
            </span>
            <strong>{summary.cancelledOrDelayedFlights}</strong>
          </div>

          <div
            className="flight-summary-icon"
            aria-hidden="true"
          >
            <i className="fa-solid fa-exclamation-triangle" />
          </div>
        </div>
      </div>

      {/* Flight management panel */}
      <div className="flight-management-panel">
        {/* Legacy-style toolbar */}
        <div className="flight-toolbar">
          <div className="flight-toolbar-left">
            <div className="flight-operation-tabs">
              {(
                [
                  ["all", copy.all],
                  ["active", copy.active],
                  ["completed", copy.completed],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={operation === value ? "active" : ""}
                  onClick={() => {
                    setOperation(value);
                    setPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="flight-search-field">
              <i className="fa-solid fa-magnifying-glass" />

              <input
                type="search"
                value={search}
                placeholder={
                  tr ? "Uçuş no ara..." : "Search flight no..."
                }
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </label>

            <select
              aria-label={copy.status}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">{copy.status}</option>

              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {getStatusLabel(status, language)}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="flight-primary-button flight-toolbar-add"
            onClick={openCreateForm}
            disabled={optionsLoading || !options}
          >
            <i className="fa-solid fa-paper-plane" />
            {tr ? "Uçuş Ekle" : "Add Flight"}
          </button>
        </div>

        {listError && (
          <div className="flight-error" role="alert">
            {listError}
          </div>
        )}

        {/* Flight table */}
        <div className="flight-table-scroll">
          <table className="flight-management-table">
            <thead>
              <tr>
                <th>{copy.flight}</th>
                <th>{copy.route}</th>
                <th>{copy.date}</th>
                <th>{copy.gate}</th>
                <th>{copy.status}</th>
                <th>{copy.pilot}</th>
                <th>{copy.actions}</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="flight-table-message"
                  >
                    {copy.loading}
                  </td>
                </tr>
              ) : flights.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="flight-table-message"
                  >
                    {copy.noFlights}
                  </td>
                </tr>
              ) : (
                flights.map((flight) => {
                  const transitions =
                    STATUS_TRANSITIONS[flight.status] ?? [];
                  const flightDeparture = new Date(flight.departureDate.slice(0, 10) + "T" + flight.departureTime + ":00").getTime();
                  const canManageFlight =
  ["SCHEDULED", "DELAYED"].includes(flight.status) &&
  Number.isFinite(flightDeparture) &&
  clock.timestamp > 0 &&
  flightDeparture > clock.timestamp;

                  return (
                    <tr key={flight.id}>
                      <td>
                        <strong className="flight-number">
                          {flight.flightNo}
                        </strong>
                      </td>

                      <td>
                        <span className="flight-route-value">
                          {flight.route.replace(" > ", " → ")}
                        </span>
                      </td>

                      <td>
                        <div className="flight-date-value">
                          <span>
                            {formatFlightDate(
                              flight.departureDate,
                              language,
                            )}
                          </span>

                          <strong>{flight.departureTime}</strong>
                        </div>
                      </td>

                      <td>
                        <span className="flight-gate-value">
                          {flight.gate ?? "—"}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`flight-status-badge status-${flight.status.toLowerCase()}`}
                        >
                          {getStatusLabel(
                            flight.status,
                            language,
                          )}
                        </span>
                      </td>

                      <td>
                        {flight.pilot?.name ?? "—"}
                      </td>

                      <td>
                        <div className="flight-row-actions">
<button
  type="button"
  className="flight-edit-button"
  onClick={() => void openEditForm(flight.id)}
  disabled={transitions.length === 0 || formLoading}
  title={transitions.length > 0 ? copy.edit : copy.locked}
  aria-label={`${copy.edit}: ${flight.flightNo}`}
>
  <i className="fa-solid fa-pen" />
</button>
                          <button type="button" className="flight-delete-button" onClick={() => setPendingAction({ kind: "delete", flight })} disabled={!canManageFlight || actionBusy} title={canManageFlight ? copy.delete : copy.locked} aria-label={`${copy.delete}: ${flight.flightNo}`}>
                            <i className="fa-solid fa-trash" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flight-pagination">
          <div className="flight-pagination-controls">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))} aria-label={copy.previous}>
              <i className="fa-solid fa-chevron-left" />
            </button>

            {getFlightPaginationItems(page, totalPages).map((item) =>
              typeof item === "number" ? (
                <button
                  type="button"
                  key={item}
                  className={item === page ? "active" : ""}
                  disabled={loading}
                  onClick={() => setPage(item)}
                  aria-current={item === page ? "page" : undefined}
                >
                  {item}
                </button>
              ) : (
                <span key={item} className="flight-pagination-ellipsis">...</span>
              ),
            )}

            <button type="button" disabled={page >= totalPages || loading} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} aria-label={copy.next}>
              <i className="fa-solid fa-chevron-right" />
            </button>
          </div>
        </div>
      </div>

      {/* Create / Edit flight modal */}
      {formOpen && (
        <div
          className="flight-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !formSaving
            ) {
              setFormOpen(false);
            }
          }}
        >
          <section
            className="flight-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="flight-form-title"
          >
            <header className="flight-modal-header">
              <div>
<h2 id="flight-form-title" className="flight-modal-title">
  <i
    className={
      editingId
        ? "fa-solid fa-edit text-success"
        : "fa-solid fa-paper-plane text-primary"
    }
    aria-hidden="true"
  />
  {editingId ? copy.editTitle : copy.createTitle}
</h2>

                <p>
                  {tr
                    ? "Uçuş bilgilerini ve ekip atamasını tamamlayın."
                    : "Complete flight details and crew assignment."}
                </p>
              </div>

              <button
                type="button"
                aria-label={copy.close}
                onClick={() => setFormOpen(false)}
                disabled={formSaving}
              >
                ×
              </button>
            </header>

                        <form onSubmit={handleFormSubmit}>
<fieldset
  className="flight-details-fieldset"
  disabled={!flightDetailsEditable}
>
              {/* Flight definition */}
              <div className="flight-modal-section">
<div className="flight-definition-title">
  {tr ? "Uçuş Tanımlama" : "Flight Definition"}
</div>

                <div className="flight-form-row">
<label className="flight-airline-field">
  {tr ? "Havayolu" : "Airline"}

  <AutocompleteField
    value={form.airlineId}
    options={(options?.airlines ?? []).map((airline) => ({
      id: airline.id,
      label: `${airline.code} — ${airline.name}`,
      searchText: `${airline.code} ${airline.name}`,
      detail: airline.code,
    }))}
    placeholder={tr ? "Havayolu seçin" : "Select an airline"}
    ariaLabel={tr ? "Havayolu" : "Airline"}
    noResultsText={tr ? "Havayolu bulunamadı" : "No airlines found"}
    locale={tr ? "tr" : "en"}
    required
    disabled={optionsLoading || !options}
    onChange={(id) => updateForm("airlineId", id)}
  />
</label>
<label className="flight-number-field">
  {tr ? "Sefer No" : "Flight No"}

  <div className="flight-number-control">
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      pattern="[0-9]{1,4}"
      required
      value={form.flightNumber}
      onChange={(event) => {
        const value = event.target.value;

        if (/^\d{0,4}$/.test(value)) {
          updateForm("flightNumber", value);
        }
      }}
      onBlur={() => {
        updateForm(
          "flightNumber",
          formatFlightNumber(form.flightNumber),
        );
      }}
      placeholder="0001"
    />

    <div className="flight-number-stepper">
      <button
        type="button"
        aria-label={tr ? "Sefer numarasını artır" : "Increase flight number"}
        title={tr ? "Artır" : "Increase"}
        disabled={form.flightNumber === "9999"}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() =>
          updateForm(
            "flightNumber",
            stepFlightNumber(form.flightNumber, 1),
          )
        }
      >
        <i className="fa-solid fa-chevron-up" aria-hidden="true" />
      </button>

      <button
        type="button"
        aria-label={tr ? "Sefer numarasını azalt" : "Decrease flight number"}
        title={tr ? "Azalt" : "Decrease"}
        disabled={
          /^\d{1,4}$/.test(form.flightNumber) &&
          Number(form.flightNumber) <= 1
        }
        onMouseDown={(event) => event.preventDefault()}
        onClick={() =>
          updateForm(
            "flightNumber",
            stepFlightNumber(form.flightNumber, -1),
          )
        }
      >
        <i className="fa-solid fa-chevron-down" aria-hidden="true" />
      </button>
    </div>
  </div>
</label>
                </div>
              </div>

{/* Flight date */}
<div className="flight-modal-section">
  <label className="flight-date-field">
    {tr ? "Uçuş Tarihi" : "Flight Date"}

    <div className="flight-date-control">
      <input
        ref={dateInputRef}
        id="flight-departure-date"
        type="text"
        className="flight-date-input"
        required
        autoComplete="off"
        inputMode="numeric"
        placeholder={tr ? "GG.AA.YYYY" : "YYYY-MM-DD"}
      />

      <button
        type="button"
        className="flight-date-calendar-trigger"
        aria-label={tr ? "Takvimi aç" : "Open calendar"}
        title={tr ? "Takvimi aç" : "Open calendar"}
onClick={() => {
  const picker = datePickerRef.current;

  if (picker) {
    (Array.isArray(picker) ? picker[0] : picker)?.open();
  }
}}
      >
        <i className="fa-solid fa-calendar-days" aria-hidden="true" />
      </button>
    </div>
  </label>
</div>

              {/* Route planning */}
              <div className="flight-modal-section">
                <label className="flight-field-title">
                  {tr ? "Rota Planlama" : "Route Planning"}
                </label>

                <div className="flight-route-picker">
                  <div className="flight-route-fields">
                    <AutocompleteField
                      value={form.originAirportId}
                      options={(options?.airports ?? []).map((airport) => ({
                        id: airport.id,
                        label: `${airport.code} — ${airport.name}`,
                        searchText: `${airport.code} ${airport.name} ${airport.city.name}`,
                        detail: airport.city.name,
                      }))}
                      placeholder={copy.origin}
                      ariaLabel={copy.origin}
                      noResultsText={tr ? "Kayıt bulunamadı" : "No records found"}
                      locale={tr ? "tr" : "en"}
                      required
                      onChange={(id) => {
                        setForm((current) => ({
                          ...current,
                          originAirportId: id,
                          destinationAirportId: "",
                          pilotId: "",
                          crewIds: [],
                        }));
                      }}
                    />

                    <AutocompleteField
                      value={form.destinationAirportId}
                      options={availableDestinations.map((airport) => ({
                        id: airport.id,
                        label: `${airport.code} — ${airport.name}`,
                        searchText: `${airport.code} ${airport.name} ${airport.city.name}`,
                        detail: airport.city.name,
                      }))}
                      placeholder={copy.destination}
                      ariaLabel={copy.destination}
                      noResultsText={tr ? "Kayıt bulunamadı" : "No records found"}
                      locale={tr ? "tr" : "en"}
                      required
                      disabled={!form.originAirportId}
                      onChange={(id) =>
                        updateForm("destinationAirportId", id)
                      }
                    />
                  </div>

                  <button
                    type="button"
                    className="flight-route-swap"
                    title={tr ? "Yönleri Değiştir" : "Swap Route"}
                    aria-label={tr ? "Yönleri Değiştir" : "Swap Route"}
                    disabled={
                      !form.originAirportId ||
                      !form.destinationAirportId ||
                      !options?.routeDurations.some(
                        (route) =>
                          route.originAirportId === form.destinationAirportId &&
                          route.destinationAirportId === form.originAirportId,
                      )
                    }
                    onClick={() => {
                      setForm((current) => ({
                        ...current,
                        originAirportId: current.destinationAirportId,
                        destinationAirportId: current.originAirportId,
                        pilotId: "",
                        crewIds: [],
                      }));
                    }}
                  >
                    <i className="fa-solid fa-right-left" />
                  </button>
                </div>

                {form.originAirportId &&
                  availableDestinations.length === 0 && (
                    <small className="flight-form-hint">
                      {copy.emptyRoute}
                    </small>
                  )}
              </div>

              {/* Time and gate */}
              <div className="flight-form-row flight-time-gate-row">
                <label>
                  {tr ? "Uçuş Saati" : "Flight Time"}

                                    <div className="flight-time-picker">
<div className="flight-time-control">
  <input
    type="text"
    className="flight-time-input"
    value={form.departureTime}
    required
    maxLength={5}
    inputMode="numeric"
    autoComplete="off"
    placeholder="12:00"
    pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
    onChange={(event) => {
      event.currentTarget.setCustomValidity("");
      updateForm(
        "departureTime",
        formatTimeInput(event.target.value),
      );
      setTimePickerOpen(false);
    }}
    onBlur={(event) => {
      const input = event.currentTarget;
      const value = input.value;

      if (!value) {
        input.setCustomValidity("");
        return;
      }

      const match =
        /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(value);

      if (!match) {
        input.setCustomValidity(
          tr
            ? "Saati SS:DD biçiminde girin. Örnek: 14:30."
            : "Enter the time in HH:MM format. Example: 14:30.",
        );
        updateForm("departureTime", "");
        input.reportValidity();
        return;
      }

      const hour = Number(match[1]);
      const minute = Number(match[2]);

      const isPastTime =
        form.departureDate === clock.today &&
        (hour < clock.hours ||
          (hour === clock.hours && minute <= clock.minutes));

      if (isPastTime) {
        input.setCustomValidity(
          tr
            ? "Geçmiş bir uçuş saati seçemezsiniz."
            : "You cannot select a past departure time.",
        );
        updateForm("departureTime", "");
        input.reportValidity();
        return;
      }

      input.setCustomValidity("");
    }}
  />

  <button
    type="button"
    className="flight-time-trigger"
    aria-label={tr ? "Saat seç" : "Select time"}
    title={tr ? "Saat seç" : "Select time"}
    aria-haspopup="true"
    aria-expanded={timePickerOpen}
    onClick={() => {
      if (timePickerOpen) {
        setTimePickerOpen(false);
      } else {
        setSelectedTimeHour(
          form.departureTime
            ? form.departureTime.slice(0, 2)
            : null,
        );
        setTimePickerOpen(true);
      }
    }}
  >
    <i className="fa-regular fa-clock" aria-hidden="true" />
  </button>
</div>

                    {timePickerOpen && (
                      <div className="flight-time-picker-menu">
                        <div
                          className="time-column"
                          role="group"
                          aria-label={tr ? "Saat" : "Hours"}
                        >
                          {Array.from({ length: 24 }, (_, hour) => {
                            const hourValue = String(hour).padStart(2, "0");
                            const isPastHour =
                              isDepartureToday && hour < clock.hours;

                            return (
                              <button
                                key={hourValue}
                                type="button"
                                className={
                                  isPastHour
                                    ? "time-box disabled"
                                    : selectedTimeHour === hourValue
                                      ? "time-box selected"
                                      : "time-box"
                                }
                                disabled={isPastHour}
                                aria-pressed={selectedTimeHour === hourValue}
                                onClick={() => setSelectedTimeHour(hourValue)}
                              >
                                {hourValue}
                              </button>
                            );
                          })}
                        </div>

                        <div
                          className="time-column"
                          role="group"
                          aria-label={tr ? "Dakika" : "Minutes"}
                        >
                          {selectedTimeHour ? (
                            Array.from({ length: 60 }, (_, minute) => {
                              const minuteValue = String(minute).padStart(2, "0");
                              const isPastMinute =
                                isDepartureToday &&
                                Number(selectedTimeHour) === clock.hours &&
                                minute <= clock.minutes;

                              const isSelectedMinute =
                                form.departureTime ===
                                `${selectedTimeHour}:${minuteValue}`;

                              return (
                                <button
                                  key={minuteValue}
                                  type="button"
                                  className={
                                    isPastMinute
                                      ? "time-box disabled"
                                      : isSelectedMinute
                                        ? "time-box selected"
                                        : "time-box"
                                  }
                                  disabled={isPastMinute}
                                  aria-pressed={isSelectedMinute}
                                  onClick={() => {
                                    updateForm(
                                      "departureTime",
                                      `${selectedTimeHour}:${minuteValue}`,
                                    );
                                    setTimePickerOpen(false);
                                  }}
                                >
                                  {minuteValue}
                                </button>
                              );
                            })
                          ) : (
                            <div className="flight-time-picker-empty">
                              {tr ? "Önce saat seçin" : "Select an hour"}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </label>

<label>
  {tr ? "Kapı No" : "Gate No"}

  <input
    type="text"
    required
    maxLength={4}
    autoComplete="off"
    spellCheck={false}
    value={form.gate}
    onChange={(event) =>
      updateForm("gate", formatGateInput(event.target.value))
    }
    onBlur={() => {
      const normalized = normalizeGateNumber(form.gate);

      if (normalized) {
        updateForm("gate", normalized);
      }
    }}
    placeholder="A-01"
  />
</label>
              </div>

              {/* Pilot */}
              <div className="flight-modal-section">
                <label>
  {tr ? "Sorumlu Pilot" : "Responsible Pilot"}

  <AutocompleteField
    value={form.pilotId}
    options={availablePilots.map((pilot) => ({
      id: pilot.id,
      label: pilot.name,
      searchText: `${pilot.name} ${pilot.currentAirport?.code ?? ""} ${pilot.currentLocation ?? ""} ${pilot.availabilityStatus}`,
      detail: [
        pilot.currentAirport?.code ??
          pilot.currentLocation ??
          (tr ? "Konum bilinmiyor" : "Location unknown"),
        getPersonnelAvailabilityLabel(pilot.availabilityStatus, tr),
        `${pilot.fatiguePoint} FP`,
        ...(pilot.fatigueWarning
          ? [tr ? "Yorgunluk uyarısı" : "Fatigue warning"]
          : []),
      ].join(" · "),
      disabled:
  pilot.availabilityStatus !== "AVAILABLE" ||
  (pilot.fatigueWarning && !canApproveHighFatigue),
    }))}
    placeholder={copy.selectPilot}
    ariaLabel={tr ? "Sorumlu Pilot" : "Responsible Pilot"}
    noResultsText={tr ? "Kayıt bulunamadı" : "No records found"}
    locale={tr ? "tr" : "en"}
    required
    disabled={
      !form.originAirportId ||
      !form.destinationAirportId ||
      !form.departureDate ||
      !form.departureTime ||
      personnelAvailabilityLoading ||
      !personnelAvailability
    }
    onChange={(id) => updateForm("pilotId", id)}
  />
</label>
{personnelAvailabilityLoading && (
  <small className="flight-form-hint">
    {tr
      ? "Personel uygunluğu kontrol ediliyor..."
      : "Checking personnel availability..."}
  </small>
)}

{personnelAvailabilityError && (
  <small className="flight-form-hint">
    {personnelAvailabilityError}
  </small>
)}

{personnelAvailability &&
  personnelAvailability.pilots.length === 0 && (
    <small className="flight-form-hint">
      {tr ? "Pilot kaydı bulunamadı." : "No pilot records found."}
    </small>
  )}
              </div>

              {/* Cabin crew */}
              <div className="flight-modal-section">
                <label>
                  {copy.selectCrew}

                                    <div
                    className="flight-crew-list"
                    role="group"
                    aria-label={tr ? "Kabin ekibi" : "Cabin crew"}
                  >
{!form.originAirportId ? (
  <div className="flight-crew-empty">
    {tr
      ? "Önce kalkış havalimanını seçin."
      : "Select an origin airport first."}
  </div>
) : !form.destinationAirportId ||
  !form.departureDate ||
  !form.departureTime ? (
  <div className="flight-crew-empty">
    {tr
      ? "Personel uygunluğu için uçuş bilgilerini tamamlayın."
      : "Complete flight details to check personnel availability."}
  </div>
) : personnelAvailabilityLoading ? (
  <div className="flight-crew-empty">
    {tr ? "Personel uygunluğu kontrol ediliyor..." : "Checking personnel availability..."}
  </div>
) : personnelAvailabilityError ? (
  <div className="flight-crew-empty">
    {personnelAvailabilityError}
  </div>
) : !personnelAvailability ? (
  <div className="flight-crew-empty">
    {tr ? "Personel uygunluk bilgisi alınamadı." : "Personnel availability could not be loaded."}
  </div>
) : availableCrew.length === 0 ? (
  <div className="flight-crew-empty">
    {tr
      ? "Kabin personeli kaydı bulunamadı."
      : "No cabin crew records found."}
  </div>
) : (
  availableCrew.map((person) => {
    const personId = String(person.id);
    const isSelected = form.crewIds.includes(personId);
    const isAvailable = person.availabilityStatus === "AVAILABLE";
    const limitReached = !isSelected && form.crewIds.length >= 8;

    const locationLabel =
      person.currentAirport?.code ??
      person.currentLocation ??
      (tr ? "Konum bilinmiyor" : "Location unknown");

    return (
      <button
        key={person.id}
        type="button"
        className={isSelected ? "crew-item active" : "crew-item"}
        aria-pressed={isSelected}
        disabled={
  !isSelected &&
  (
    limitReached ||
    !isAvailable ||
    (person.fatigueWarning && !canApproveHighFatigue)
  )
}
        onClick={() => {
          const nextCrewIds = isSelected
            ? form.crewIds.filter((id) => id !== personId)
            : [...form.crewIds, personId];

          if (nextCrewIds.length <= 8) {
            updateForm("crewIds", nextCrewIds);
          }
        }}
      >
        <span className="crew-item-content">
          <span className="crew-item-name">{person.name}</span>

          <span className="crew-item-meta">
            {locationLabel} · {person.fatiguePoint} FP
          </span>

          <span
            className={`crew-item-status ${
              isAvailable ? "is-available" : "is-unavailable"
            }`}
          >
            {getPersonnelAvailabilityLabel(person.availabilityStatus, tr)}
          </span>

          {person.fatigueWarning && (
            <span className="crew-item-fatigue-warning">
              {tr ? "Yorgunluk uyarısı" : "Fatigue warning"}
            </span>
          )}
        </span>

        <span className="crew-item-indicator" aria-hidden="true">
          {isSelected ? "✓" : "+"}
        </span>
      </button>
    );
  })
)}
                  </div>

                  <div className="flight-crew-count">
                    <span>
                      {tr ? "Seçilen kabin ekibi" : "Selected cabin crew"}
                    </span>
                    <strong>{form.crewIds.length}/8</strong>
                  </div>
                </label>

                <div className="flight-crew-info">
                  <small className="flight-form-hint">
                    {tr ? "Seçilen:" : "Selected:"}{" "}
                    <strong>{form.crewIds.length}</strong>
                  </small>

                  {personnelAvailability &&
  availableCrew.length === 0 && (
                    <small className="flight-form-hint">
                      {copy.noCrew}
                    </small>
                  )}
                </div>

                <small className="flight-form-hint">
                  {copy.crewHint}
                </small>
              </div>
              {selectedHighFatiguePersonnel.length > 0 && (
  <div className="flight-modal-section flight-fatigue-approval">
    <div className="flight-fatigue-approval-warning" role="alert">
      <strong>
        {tr
          ? "Yüksek yorgunluk uyarısı"
          : "High fatigue warning"}
      </strong>

      <ul>
        {selectedHighFatiguePersonnel.map((person) => (
          <li key={person.id}>
            {person.name} — {person.fatiguePoint} FP
          </li>
        ))}
      </ul>

      <p>
        {canApproveHighFatigue
          ? tr
            ? "Bu personelin atanması için yönetici onayı ve gerekçe gereklidir."
            : "Manager approval and a reason are required to assign this personnel."
          : tr
            ? "Bu personeli atamak için SYSTEM_ADMIN veya OPERATIONS_ADMIN onayı gerekir."
            : "SYSTEM_ADMIN or OPERATIONS_ADMIN approval is required to assign this personnel."}
      </p>
    </div>

    {canApproveHighFatigue && (
      <label className="flight-fatigue-approval-label">
        {tr ? "Yönetici Onay Gerekçesi" : "Manager Approval Reason"}

        <textarea
          value={form.fatigueApprovalReason}
          onChange={(event) =>
            updateForm("fatigueApprovalReason", event.target.value)
          }
          maxLength={500}
          rows={3}
          required
          placeholder={
            tr
              ? "Yüksek yorgunluklu personelin atanma gerekçesini yazın..."
              : "Enter the reason for assigning high-fatigue personnel..."
          }
        />

        <small className="flight-form-hint">
          {tr
            ? "En fazla 500 karakter. Bu gerekçe onay geçmişine kaydedilir."
            : "Maximum 500 characters. This reason will be stored in the approval history."}
        </small>
      </label>
    )}
  </div>
)}
</fieldset>
<div className="flight-modal-section flight-status-form-section">
  <label id="flight-form-status-label">
    {copy.changeStatus}
  </label>

  <FlightStatusSelect
    value={form.status}
    options={
      editingFlightStatus === null
        ? (["SCHEDULED", "DELAYED"] as FlightStatus[])
        : [
            editingFlightStatus,
            ...(STATUS_TRANSITIONS[editingFlightStatus] ?? []),
          ]
    }
    language={language}
    placeholder={tr ? "Durum Seçiniz..." : "Select status..."}
    labelledBy="flight-form-status-label"
    onChange={(status) => updateForm("status", status)}
  />
</div>
              {formError && (
                <div className="flight-error" role="alert">
                  {formError}
                </div>
              )}

              {/* Submit */}
              <div className="flight-modal-submit">
                <button
                  type="submit"
                  className="flight-primary-button"
                  disabled={
                    formSaving ||
                    formLoading ||
                    optionsLoading
                  }
                >
                  {formSaving
                    ? copy.saving
                    : editingId
                      ? copy.update
                      : copy.save}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {pendingAction && (
        <div
          className="flight-confirm-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !actionBusy) {
              setPendingAction(null);
            }
          }}
        >
          <section className="flight-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="flight-confirm-title">
            <div className="flight-confirm-icon">
              <i className={pendingAction.kind === "delete" ? "fa-solid fa-trash" : "fa-solid fa-ban"} />
            </div>
            <h2 id="flight-confirm-title">
              {pendingAction.kind === "delete" ? copy.deleteTitle : copy.cancelTitle}
            </h2>
            <p>
              {pendingAction.kind === "delete" ? copy.deleteConfirmation : copy.cancelConfirmation}
              {" "}{pendingAction.flight.flightNo}
            </p>
            <div className="flight-confirm-actions">
              <button type="button" className="flight-confirm-secondary" onClick={() => setPendingAction(null)} disabled={actionBusy}>
                {copy.cancel}
              </button>
              <button type="button" className="flight-confirm-danger" onClick={() => void confirmPendingAction()} disabled={actionBusy}>
                {actionBusy ? copy.processing : pendingAction.kind === "delete" ? copy.delete : copy.cancelFlight}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

export default FlightManagementPage;
