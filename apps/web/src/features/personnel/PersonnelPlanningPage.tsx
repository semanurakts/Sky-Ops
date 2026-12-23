import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";

import "./PersonnelPlanningPage.css";

type DashboardLanguage = "tr" | "en";
type PersonnelRole = "Pilot" | "Kabin Memuru";
type PersonnelFilter = "all" | "pilots" | "cabin";

type PersonnelNotice =
  | {
      type: "success";
      key: "add" | "update" | "delete";
    }
  | {
      type: "success";
      key: "deleteAll";
      deleted: number;
      skipped: number;
    }
  | {
      type: "error";
      message: string;
    };

interface PersonnelGender {
  id: string;
  name: string;
  icon: string | null;
}

interface Personnel {
  id: string;
  personnelNumber: number;
  name: string;
  role: string;
  genderId: string | null;
  lastUpdate: string | null;
  flightHours: number;
  dailyFlightHours: number;
  fatiguePoint: number;
  status: string;
  risk: string | null;
  currentLocation: string | null;
  currentAirportId: string | null;
  gender: PersonnelGender | null;
  currentAirport: {
    id: string;
    code: string;
    name: string;
  } | null;
  _count: {
    pilotFlights: number;
    crewAssignments: number;
  };
}

interface PersonnelFlight {
  id: string;
  flightNo: string;
  route: string;
  departureDate: string;
  departureTime: string;
  status: string;
  gate: string | null;
  airline: {
    code: string;
    name: string;
  } | null;
}

interface PersonnelPayload {
  name: string;
  role: PersonnelRole;
  genderId: string;
}

interface PersonnelListResponse {
  personnel: Personnel[];
}

interface PersonnelMutationResponse {
  personnel: Personnel;
}

interface PersonnelHistoryResponse {
  flights: PersonnelFlight[];
}

interface DeletePersonnelResponse {
  deletedCount: number;
  skippedCount: number;
}

interface ApiErrorResponse {
  error?: {
    message?: string;
  };
}

interface PersonnelPlanningPageProps {
  language: DashboardLanguage;
}

interface AutocompleteOption {
  code: string;
  label: string;
  icon: string;
}

interface AutocompleteFieldProps {
  id: string;
  label: string;
  placeholder: string;
  selectedCode: string;
  options: AutocompleteOption[];
  noResults: string;
  error?: string;
  onSelect: (code: string) => void;
  onArrowDownWhenClosed?: () => void;
  onArrowUpWhenClosed?: () => void;
}

type PendingConfirmation =
  | {
      kind: "deleteOne";
      person: Personnel;
    }
  | {
      kind: "deleteAll";
    }
  | {
      kind: "update";
      person: Personnel;
      payload: PersonnelPayload;
    };

const API_URL = "/api/personnel";
const PAGE_SIZE = 15;

const genderCodes = {
  male: "1",
  female: "2",
};

/* -------------------------------------------------
   API
------------------------------------------------- */

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const result: unknown =
    response.status === 204
      ? null
      : await response.json().catch(() => null);

  if (!response.ok) {
    const apiError = result as ApiErrorResponse | null;

    throw new Error(
      apiError?.error?.message ??
        `Request failed with status ${response.status}`,
    );
  }

  return result as T;
}

/* -------------------------------------------------
   HELPERS
------------------------------------------------- */

function formatDate(
  value: string | null | undefined,
  language: DashboardLanguage,
): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(
    language === "tr" ? "tr-TR" : "en-GB",
    { dateStyle: "medium" },
  ).format(date);
}

function isAvailable(status: string): boolean {
  return status === "Müsait" || status === "AVAILABLE";
}

function getFatigueClass(value: number): string {
  if (value > 80) return "danger";
  if (value > 50) return "warning";
  return "success";
}

function getFlightStatus(
  status: string,
  language: DashboardLanguage,
): string {
  const tr = language === "tr";

  const translations: Record<string, { tr: string; en: string }> = {
    SCHEDULED: { tr: "Zamanında", en: "Scheduled" },
    DELAYED: { tr: "Gecikmeli", en: "Delayed" },
    BOARDING: { tr: "Yolcu Alımı", en: "Boarding" },
    DEPARTED: { tr: "Kalktı", en: "Departed" },
    ARRIVED: { tr: "İndi", en: "Landed" },
    CANCELLED: { tr: "İptal", en: "Cancelled" },
  };

  return translations[status]?.[tr ? "tr" : "en"] ?? status;
}

function getFlightStatusClass(status: string): string {
  if (status === "CANCELLED") return "cancelled";
  if (status === "ARRIVED") return "arrived";
  if (status === "DELAYED") return "delayed";
  return "normal";
}

/* -------------------------------------------------
   PERSONNEL ICON HELPERS
------------------------------------------------- */

function getPersonnelIcon(
  role: string,
  genderId: string | null,
): string {
  const isMale = genderId === genderCodes.male;

  if (role === "Kabin Memuru") {
    return "fa-solid fa-user-nurse";
  }

  if (role === "Pilot") {
    return isMale
      ? "fa-solid fa-user-tie"
      : "fi fi-ss-user-tie-hair-long";
  }

  return "fa-solid fa-user";
}

function getPersonnelIconColorClass(
  genderId: string | null,
): string {
  return genderId === genderCodes.male ? "male" : "female";
}

/* -------------------------------------------------
   KEYBOARD-SUPPORTED AUTOCOMPLETE
------------------------------------------------- */

function AutocompleteField({
  id,
  label,
  error,
  placeholder,
  selectedCode,
  options,
  noResults,
  onSelect,
  onArrowDownWhenClosed,
  onArrowUpWhenClosed,
}: AutocompleteFieldProps) {
  const selectedOption = options.find(
    (option) => option.code === selectedCode,
  );

  const [inputValue, setInputValue] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  const displayedValue = isEditing
    ? inputValue
    : selectedOption?.label ?? "";

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const filteredOptions = options.filter((option) => {
    const term = inputValue
      .toLocaleLowerCase("tr-TR")
      .trim();

    return (
      !term ||
      option.label
        .toLocaleLowerCase("tr-TR")
        .includes(term)
    );
  });

  function handleChange(value: string) {
    setInputValue(value);
    setIsEditing(true);
    onSelect("");
    setActiveIndex(-1);
    setIsOpen(true);
  }

  function chooseOption(option: AutocompleteOption) {
    setInputValue(option.label);
    setIsEditing(false);
    onSelect(option.code);
    setIsOpen(false);
    setActiveIndex(-1);
  }

function handleKeyDown(
  event: KeyboardEvent<HTMLInputElement>,
) {
  if (event.key === "ArrowDown") {
    event.preventDefault();

    if (!isOpen) {
      onArrowDownWhenClosed?.();
      return;
    }

    setActiveIndex((current) => {
      if (filteredOptions.length === 0) return -1;

      if (current < 0) return 0;

      return (current + 1) % filteredOptions.length;
    });

    return;
  }

  if (event.key === "ArrowUp") {
    event.preventDefault();

    if (!isOpen) {
      onArrowUpWhenClosed?.();
      return;
    }

    setActiveIndex((current) => {
      if (filteredOptions.length === 0) return -1;

      return current <= 0
        ? filteredOptions.length - 1
        : current - 1;
    });

    return;
  }

  if (event.key === "Enter") {
    event.preventDefault();

    if (!isOpen) {
      onArrowDownWhenClosed?.();
      return;
    }

    const selectedOption =
      activeIndex >= 0
        ? filteredOptions[activeIndex]
        : filteredOptions[0];

    if (selectedOption) {
      chooseOption(selectedOption);
    }

    return;
  }

  if (event.key === "Escape") {
    setIsOpen(false);
    setActiveIndex(-1);
  }
}

  return (
    <div className="personnel-autocomplete-field">
      <label htmlFor={id}>{label}</label>

      <div className="personnel-autocomplete-wrapper">
        <input
          id={id}
          type="text"
          value={displayedValue}
          placeholder={placeholder}
          autoComplete="off"
          aria-expanded={isOpen}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-controls={`${id}-dropdown`}
          aria-autocomplete="list"
          onChange={(event) => handleChange(event.target.value)}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          onKeyDown={handleKeyDown}
        />

        <i className="fa-solid fa-chevron-down personnel-autocomplete-arrow" />

        {isOpen && (
          <ul
            id={`${id}-dropdown`}
            className="personnel-autocomplete-dropdown"
            role="listbox"
          >
            {filteredOptions.length === 0 ? (
              <li className="personnel-autocomplete-empty">
                <i className="fa-solid fa-magnifying-glass-minus" />
                {noResults}
              </li>
            ) : (
              filteredOptions.map((option, index) => (
                <li
                  key={option.code}
                  role="option"
                  aria-selected={selectedCode === option.code}
                  className={
                    activeIndex === index ? "active" : ""
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => chooseOption(option)}
                >
<i className={option.icon} />
                  <strong>{option.label}</strong>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      {error && (
  <span
    id={`${id}-error`}
    className="personnel-field-error"
    role="alert"
  >
    {error}
  </span>
)}
    </div>
  );
}

/* -------------------------------------------------
   MAIN PAGE
------------------------------------------------- */
function formatPersonnelNumber(value: number): string {
  return `P-${String(value).padStart(4, "0")}`;
}

function PersonnelPlanningPage({
  language,
}: PersonnelPlanningPageProps) {
  const tr = language === "tr";

  const [personnel, setPersonnel] = useState<Personnel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [loadError, setLoadError] = useState("");

  const [notice, setNotice] = useState<PersonnelNotice | null>(null);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<PersonnelFilter>("all");
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPersonnel, setEditingPersonnel] =
    useState<Personnel | null>(null);

  const [name, setName] = useState("");
  const [role, setRole] = useState<PersonnelRole | "">("");
  const [genderId, setGenderId] = useState("");
  const [showFieldErrors, setShowFieldErrors] = useState(false);

  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);

  const [confirming, setConfirming] = useState(false);

  const [selectedPersonnel, setSelectedPersonnel] =
    useState<Personnel | null>(null);

  const [history, setHistory] = useState<PersonnelFlight[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  /* -------------------------------------------------
     TRANSLATIONS
  ------------------------------------------------- */

  const text = {
    total: tr ? "Toplam Ekip" : "Total Crew",
    available: tr ? "Operasyona Hazır" : "Ready for Ops",
    fatigueLimit: tr ? "Yorgunluk Sınırında" : "At Fatigue Limit",

    add: tr ? "Personel Ekle" : "Add Personnel",
    deleteAll: tr ? "Tümünü Sil" : "Delete All",

    search: tr ? "İsim veya ID ara..." : "Search name or ID...",
    all: tr ? "Tümü" : "All",
    pilots: tr ? "Pilotlar" : "Pilots",
    cabin: tr ? "Kabin Ekibi" : "Cabin Crew",

    personnel: tr ? "Personel" : "Personnel",
    role: tr ? "Görevi" : "Role",
    dailyHours: tr ? "Son 24s Uçuş" : "Last 24h Flight",
    fatigue: tr ? "Yorgunluk Analizi" : "Fatigue Analysis",
    status: tr ? "Durum" : "Status",
    actions: tr ? "İşlemler" : "Actions",

    availableStatus: tr ? "Müsait" : "Available",
    tiredStatus: tr ? "Yorgun" : "Fatigued",

    pilot: "Pilot",
    cabinRole: tr ? "Kabin Memuru" : "Cabin Crew",

    addTitle: tr ? "Yeni Personel Kaydı" : "New Personnel Registration",
    editTitle: tr ? "Personel Güncelle" : "Update Personnel",
    formInfo: tr ? "Personel Bilgileri" : "Personnel Information",
    name: tr ? "Ad Soyad" : "Full Name",
    gender: tr ? "Cinsiyet" : "Gender",
    assignedRole: tr ? "Görev Rolü" : "Assigned Role",
    genderRequired: tr
  ? "Lütfen cinsiyet seçiniz."
  : "Please select a gender.",

roleRequired: tr
  ? "Lütfen görev rolü seçiniz."
  : "Please select a role.",
    select: tr ? "Seçiniz..." : "Select...",
    noRecords: tr ? "Kayıt bulunamadı" : "No records found",
    save: tr ? "Kaydı Tamamla" : "Complete Registration",
    update: tr ? "Güncelle" : "Update",

    cancel: tr ? "İptal" : "Cancel",
    confirm: tr ? "Onayla" : "Confirm",
    close: tr ? "Kapat" : "Close",
    processing: tr ? "İşleniyor..." : "Processing...",

    delete: tr ? "Sil" : "Delete",
    edit: tr ? "Düzenle" : "Edit",
    view: tr ? "Profili Görüntüle" : "View Profile",

    loading: tr ? "Personel bilgileri yükleniyor..." : "Loading personnel...",
    empty: tr ? "Personel kaydı bulunamadı." : "No personnel records found.",
    loadError: tr ? "Personel listesi yüklenemedi." : "Could not load personnel.",

    addSuccess: tr ? "Personel başarıyla eklendi." : "Personnel created successfully.",
    updateSuccess: tr ? "Personel bilgileri güncellendi." : "Personnel updated successfully.",
    deleteSuccess: tr ? "Personel başarıyla silindi." : "Personnel deleted successfully.",

    profileSummary: tr ? "Aylık Performans Özeti" : "Monthly Performance Summary",
    activeFlight: tr ? "Aktif Uçuş (Saat)" : "Active Flight (Hrs)",
    fatigueIndex: tr ? "Yorgunluk Endeksi" : "Fatigue Index",
    recentFlights: tr ? "Son Uçuş Hareketleri" : "Recent Flight Movements",
    noFlightRecord: tr ? "Henüz uçuş kaydı bulunmuyor." : "No flight records found yet.",

    onTime: tr ? "Zamanında" : "On Time",
    delayed: tr ? "Gecikmeli" : "Delayed",
    boarding: tr ? "Yolcu Alımı" : "Boarding",
    landed: tr ? "İndi" : "Landed",
    cancelled: tr ? "İptal" : "Cancelled",

    previous: tr ? "Önceki" : "Previous",
    next: tr ? "Sonraki" : "Next",

    validation: tr
      ? "Lütfen görev ve cinsiyet alanlarını listeden seçiniz."
      : "Please select both role and gender from the lists.",

    invalidName: tr
      ? "Ad soyad 2 ile 150 karakter arasında olmalıdır."
      : "Name must contain between 2 and 150 characters.",

    deleteTitle: tr ? "Personel Siliniyor" : "Deleting Personnel",
    deleteDescription: tr
      ? "Seçilen personel sistemden silinecek. Onaylıyor musunuz?"
      : "The selected personnel will be deleted. Do you confirm?",

    deleteBlocked: tr
      ? "Uçuş görevi veya kullanıcı hesabı bağlantısı bulunan personel silinemez."
      : "Personnel with flight assignments or linked user accounts cannot be deleted.",

    deleteAllTitle: tr ? "KRİTİK TEMİZLİK" : "CRITICAL CLEANUP",
    deleteAllDescription: tr
      ? "Yalnızca uçuş görevi bulunmayan ve kullanıcı hesabına bağlı olmayan personeller silinecek. Devam etmek istiyor musunuz?"
      : "Only personnel without flight assignments or linked user accounts will be deleted. Do you want to continue?",

    deleteAllResult: (deleted: number, skipped: number) =>
      tr
        ? `${deleted} personel silindi. ${skipped} personel uçuş veya kullanıcı hesabı bağlantısı nedeniyle korundu.`
        : `${deleted} personnel deleted. ${skipped} were protected because of flight assignments or linked accounts.`,

    updateTitle: tr ? "Personel Güncelle" : "Update Personnel",
    updateDescription: tr
      ? "Personel bilgileri güncellenecek. Onaylıyor musunuz?"
      : "Personnel information will be updated. Do you confirm?",

    profile: tr ? "Personel Profili" : "Personnel Profile",
  };

  function getNoticeMessage(currentNotice: PersonnelNotice): string {
    if (currentNotice.type === "error") {
      return currentNotice.message;
    }

    switch (currentNotice.key) {
      case "add":
        return text.addSuccess;

      case "update":
        return text.updateSuccess;

      case "delete":
        return text.deleteSuccess;

      case "deleteAll":
        return text.deleteAllResult(
          currentNotice.deleted,
          currentNotice.skipped,
        );
    }
  }

  /* -------------------------------------------------
     AUTOCOMPLETE OPTIONS
  ------------------------------------------------- */

const roleOptions: AutocompleteOption[] = [
  {
    code: "Pilot",
    label: text.pilot,
    icon:
      genderId === genderCodes.female
        ? "fi fi-ss-user-tie-hair-long personnel-pilot-female"
        : "fa-solid fa-user-tie personnel-pilot-male",
  },
  {
    code: "Kabin Memuru",
    label: text.cabinRole,
    icon: `fa-solid fa-user-nurse ${
      genderId === genderCodes.female
        ? "personnel-cabin-female"
        : "personnel-cabin-male"
    }`,
  },
];

  const genderOptions: AutocompleteOption[] = [
    {
      code: genderCodes.male,
      label: tr ? "Erkek" : "Male",
      icon: "fa-solid fa-mars text-primary",
    },
    {
      code: genderCodes.female,
      label: tr ? "Kadın" : "Female",
      icon: "fa-solid fa-venus text-danger",
    },
  ];

  /* -------------------------------------------------
     LOAD PERSONNEL
  ------------------------------------------------- */

  const fetchPersonnel = useCallback(async (): Promise<Personnel[]> => {
    const result = await apiRequest<PersonnelListResponse>("");

    return result.personnel;
  }, []);

  const loadPersonnel = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    try {
      const result = await fetchPersonnel();
      setPersonnel(result);
    } catch (error) {
      setLoadError(
        error instanceof Error
          ? error.message
          : tr
            ? "Personel listesi yüklenemedi."
            : "Could not load personnel.",
      );
    } finally {
      setLoading(false);
    }
  }, [fetchPersonnel, tr]);

  useEffect(() => {
    let cancelled = false;

    fetchPersonnel()
      .then((result) => {
        if (cancelled) return;

        setPersonnel(result);
        setLoadError("");
      })
      .catch((error: unknown) => {
        if (cancelled) return;

        setLoadError(
          error instanceof Error
            ? error.message
            : tr
              ? "Personel listesi yüklenemedi."
              : "Could not load personnel.",
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fetchPersonnel, tr]);

  /* -------------------------------------------------
     SEARCH / FILTER / PAGINATION
  ------------------------------------------------- */

  const filteredPersonnel = useMemo(() => {
    const term = search
      .trim()
      .toLocaleLowerCase(tr ? "tr-TR" : "en-GB");

    return personnel.filter((person) => {
      const matchesSearch =
        !term ||
        person.name
          .toLocaleLowerCase(tr ? "tr-TR" : "en-GB")
          .includes(term) ||
        person.id.toLocaleLowerCase().includes(term);

      const matchesRole =
        filter === "all" ||
        (filter === "pilots" && person.role === "Pilot") ||
        (filter === "cabin" && person.role === "Kabin Memuru");

      return matchesSearch && matchesRole;
    });
  }, [personnel, search, filter, tr]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredPersonnel.length / PAGE_SIZE),
  );

  const currentPage = Math.min(page, totalPages);

  const visiblePersonnel = filteredPersonnel.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const availableCount = personnel.filter((person) =>
    isAvailable(person.status),
  ).length;

  const fatigueCount = personnel.filter(
    (person) => person.fatiguePoint >= 80,
  ).length;

  /* -------------------------------------------------
     CREATE / EDIT MODAL
  ------------------------------------------------- */

  function openCreateModal() {
    setEditingPersonnel(null);
    setName("");
    setRole("");
    setGenderId("");
    setNotice(null);
    setModalOpen(true);
  }

  function openEditModal(person: Personnel) {
    setEditingPersonnel(person);
    setName(person.name);

    setRole(
      person.role === "Pilot" || person.role === "Kabin Memuru"
        ? person.role
        : "",
    );

    setGenderId(person.genderId ?? "");
    setNotice(null);
    setModalOpen(true);
  }

  function closeModal() {
    if (saving || confirming) return;

    setModalOpen(false);
    setEditingPersonnel(null);
    setName("");
    setRole("");
    setGenderId("");
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);
    setShowFieldErrors(true);

    const trimmedName = name.trim();

    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setNotice({
        type: "error",
        message: text.invalidName,
      });
      return;
    }

if (!role || !genderId) {
  return;
}

    const payload: PersonnelPayload = {
      name: trimmedName,
      role,
      genderId,
    };

    if (editingPersonnel) {
      setPendingConfirmation({
        kind: "update",
        person: editingPersonnel,
        payload,
      });
      return;
    }

    setSaving(true);

    try {
      await apiRequest<PersonnelMutationResponse>("", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setModalOpen(false);
      setNotice({
        type: "success",
        key: "add",
      });

      setName("");
      setRole("");
      setGenderId("");

      await loadPersonnel();
    } catch (error) {
      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Request failed.",
      });
    } finally {
      setSaving(false);
    }
  }

  /* -------------------------------------------------
     DELETE / CONFIRMATION ACTIONS
  ------------------------------------------------- */

  function handleDelete(person: Personnel) {
    setNotice(null);
    setPendingConfirmation({
      kind: "deleteOne",
      person,
    });
  }

  function handleDeleteAll() {
    if (personnel.length === 0 || confirming) return;

    setNotice(null);
    setPendingConfirmation({ kind: "deleteAll" });
  }

  async function handleConfirmAction() {
    if (!pendingConfirmation || confirming) return;

    const action = pendingConfirmation;

    setConfirming(true);
    setNotice(null);

    try {
      if (action.kind === "update") {
        await apiRequest<PersonnelMutationResponse>(
          `/${encodeURIComponent(action.person.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(action.payload),
          },
        );

        setModalOpen(false);
        setEditingPersonnel(null);

        setNotice({
          type: "success",
          key: "update",
        });
      }

      if (action.kind === "deleteOne") {
        setBusyId(action.person.id);

        await apiRequest<void>(
          `/${encodeURIComponent(action.person.id)}`,
          { method: "DELETE" },
        );

        if (selectedPersonnel?.id === action.person.id) {
          setSelectedPersonnel(null);
          setHistory([]);
        }

        setNotice({
          type: "success",
          key: "delete",
        });
      }

      if (action.kind === "deleteAll") {
        const result =
          await apiRequest<DeletePersonnelResponse>("", {
            method: "DELETE",
          });

        setNotice({
          type: "success",
          key: "deleteAll",
          deleted: result.deletedCount,
          skipped: result.skippedCount,
        });
      }

      setPendingConfirmation(null);
      await loadPersonnel();
    } catch (error) {
      setPendingConfirmation(null);

      setNotice({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : text.deleteBlocked,
      });
    } finally {
      setBusyId(null);
      setConfirming(false);
    }
  }

  /* -------------------------------------------------
     PROFILE / FLIGHT HISTORY
  ------------------------------------------------- */

  async function openProfile(person: Personnel) {
    setSelectedPersonnel(person);
    setHistory([]);
    setHistoryError("");
    setHistoryLoading(true);

    try {
      const result =
        await apiRequest<PersonnelHistoryResponse>(
          `/${encodeURIComponent(person.id)}/history`,
        );

      setHistory(result.flights);
    } catch (error) {
      setHistoryError(
        error instanceof Error
          ? error.message
          : "Could not load flight history.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function closeProfile() {
    setSelectedPersonnel(null);
    setHistory([]);
    setHistoryError("");
  }

  /* -------------------------------------------------
     CONFIRMATION TEXT
  ------------------------------------------------- */

  const confirmationTitle =
    pendingConfirmation?.kind === "deleteAll"
      ? text.deleteAllTitle
      : pendingConfirmation?.kind === "update"
        ? text.updateTitle
        : text.deleteTitle;

  const confirmationDescription =
    pendingConfirmation?.kind === "deleteAll"
      ? text.deleteAllDescription
      : pendingConfirmation?.kind === "update"
        ? text.updateDescription
        : pendingConfirmation
          ? `${text.deleteDescription}\n\n${pendingConfirmation.person.name}`
          : "";

  const confirmationButton =
    pendingConfirmation?.kind === "deleteAll"
      ? text.deleteAll
      : pendingConfirmation?.kind === "update"
        ? text.update
        : text.delete;

  /* -------------------------------------------------
     RENDER
  ------------------------------------------------- */

  return (
    <div className="personnel-page">

      {notice && (
        <div
          className={`personnel-notice ${notice.type}`}
          role="status"
        >
          <i
            className={
              notice.type === "success"
                ? "fa-solid fa-circle-check"
                : "fa-solid fa-circle-exclamation"
            }
          />

          <span>{getNoticeMessage(notice)}</span>

          <button
            type="button"
            aria-label={text.close}
            onClick={() => setNotice(null)}
          >
            <i className="fa-solid fa-xmark" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="personnel-notice error" role="alert">
          <i className="fa-solid fa-circle-exclamation" />
          <span>{loadError}</span>

          <button
            type="button"
            onClick={() => void loadPersonnel()}
          >
            <i className="fa-solid fa-rotate" />
          </button>
        </div>
      )}

      {/* KPI CARDS */}

      <section className="personnel-kpis">

        <article className="personnel-kpi-card border-blue">
          <div className="personnel-kpi-content">
            <span>{text.total}</span>
            <strong>{personnel.length}</strong>
          </div>

          <div className="personnel-kpi-icon blue">
            <i className="fa-solid fa-users" />
          </div>
        </article>

        <article className="personnel-kpi-card border-green">
          <div className="personnel-kpi-content">
            <span>{text.available}</span>
            <strong>{availableCount}</strong>
          </div>

          <div className="personnel-kpi-icon green">
            <i className="fa-solid fa-user-check" />
          </div>
        </article>

        <article className="personnel-kpi-card border-red">
          <div className="personnel-kpi-content">
            <span>{text.fatigueLimit}</span>
            <strong>{fatigueCount}</strong>
          </div>

          <div className="personnel-kpi-icon red">
            <i className="fa-solid fa-battery-quarter" />
          </div>
        </article>

      </section>

      {/* PERSONNEL TABLE */}

      <section className="personnel-card">

        <div className="personnel-list-toolbar">

          <div className="personnel-list-controls">

            <div className="personnel-search">
              <i className="fa-solid fa-magnifying-glass" />

              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder={text.search}
              />
            </div>

            <div
              className="personnel-filters"
              role="group"
              aria-label={text.role}
            >
              <button
                type="button"
                className={filter === "all" ? "active" : ""}
                onClick={() => {
                  setFilter("all");
                  setPage(1);
                }}
              >
                {text.all}
              </button>

              <button
                type="button"
                className={filter === "pilots" ? "active" : ""}
                onClick={() => {
                  setFilter("pilots");
                  setPage(1);
                }}
              >
                {text.pilots}
              </button>

              <button
                type="button"
                className={filter === "cabin" ? "active" : ""}
                onClick={() => {
                  setFilter("cabin");
                  setPage(1);
                }}
              >
                {text.cabin}
              </button>
            </div>

          </div>

          <div className="personnel-heading-actions">

            <button
              type="button"
              className="personnel-delete-all-button"
              onClick={handleDeleteAll}
              disabled={loading || personnel.length === 0 || confirming}
            >
              <i className="fa-solid fa-trash-can" />
              {text.deleteAll}
            </button>

            <button
              type="button"
              className="personnel-primary-button"
              onClick={openCreateModal}
            >
              <i className="fa-solid fa-user-plus" />
              {text.add}
            </button>

          </div>

        </div>

        {loading ? (
          <div className="personnel-empty">
            <i className="fa-solid fa-spinner fa-spin" />
            <span>
              {tr
                ? "Personel bilgileri yükleniyor..."
                : "Loading personnel..."}
            </span>
          </div>
        ) : visiblePersonnel.length === 0 ? (
          <div className="personnel-empty">
            <i className="fa-solid fa-users" />
            <span>{text.empty}</span>
          </div>
        ) : (
          <>

            <div className="personnel-table-wrapper">
              <table className="personnel-table">

                <thead>
                  <tr>
                    <th>{text.personnel}</th>
                    <th>{text.role}</th>
                    <th>{text.dailyHours}</th>
                    <th>{text.fatigue}</th>
                    <th>{text.status}</th>
                    <th className="text-end">{text.actions}</th>
                  </tr>
                </thead>

                <tbody>

                  {visiblePersonnel.map((person) => {
                    const fatigue = person.fatiguePoint || 0;
                    const fatigueClass = getFatigueClass(fatigue);
                    const isMale =
                      person.genderId === genderCodes.male;

                    return (
                      <tr key={person.id}>

                        <td>
                          <div className="personnel-identity">

<span className="personnel-identity-icon-wrap">
<i
  className={`personnel-gender-icon ${getPersonnelIconColorClass(
    person.genderId,
  )} ${getPersonnelIcon(
    person.role,
    person.genderId,
  )}`}
  title={
    person.gender?.name ??
    (isMale
      ? tr
        ? "Erkek"
        : "Male"
      : tr
        ? "Kadın"
        : "Female")
  }
/>
</span>

                            <div>
                              <strong>{person.name}</strong>
                              <small>
  {language === "tr" ? "Personel No" : "Personnel No."}:{" "}
  {formatPersonnelNumber(person.personnelNumber)}
</small>
                            </div>

                          </div>
                        </td>

                        <td>
                          <span
  className={`personnel-role ${
    person.role === "Pilot"
      ? "personnel-role--pilot"
      : "personnel-role--cabin"
  }`}
>
                            {person.role === "Pilot"
                              ? text.pilot
                              : text.cabinRole}
                          </span>
                        </td>

                        <td>
                          <strong className="personnel-hours">
                            {Number(person.dailyFlightHours || 0).toFixed(1)}
                          </strong>
                          <span className="personnel-hour-label">
                            {tr ? " Saat" : " Hrs"}
                          </span>
                        </td>

                        <td className="personnel-fatigue-cell">
                          <div className="personnel-fatigue">

                            <div className="personnel-fatigue-track">
                              <div
                                className={`personnel-fatigue-value ${fatigueClass}`}
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(0, fatigue),
                                  )}%`,
                                }}
                              />
                            </div>

                            <strong>%{Math.round(fatigue)}</strong>

                          </div>
                        </td>

                        <td>
                          <span
                            className={`personnel-status ${
                              fatigue >= 80 ? "critical" : "available"
                            }`}
                          >
                            {isAvailable(person.status)
                              ? text.availableStatus
                              : person.status === "Yorgun"
                                ? text.tiredStatus
                                : person.status}
                          </span>
                        </td>

                        <td className="text-end">
                          <div className="personnel-row-actions">

                            <button
                              type="button"
                              className="view"
                              title={text.view}
                              aria-label={text.view}
                              onClick={() => void openProfile(person)}
                            >
                              <i className="fa-solid fa-eye" />
                            </button>

                            <button
                              type="button"
                              className="edit"
                              title={text.edit}
                              aria-label={text.edit}
                              onClick={() => openEditModal(person)}
                            >
                              <i className="fa-solid fa-edit" />
                            </button>

                            <button
                              type="button"
                              className="delete"
                              title={text.delete}
                              aria-label={text.delete}
                              disabled={busyId === person.id}
                              onClick={() => handleDelete(person)}
                            >
                              <i className="fa-solid fa-trash" />
                            </button>

                          </div>
                        </td>

                      </tr>
                    );
                  })}

                </tbody>
              </table>
            </div>

            {/* NUMBERED PAGINATION */}

            <nav
              className="personnel-pagination"
              aria-label={tr ? "Personel sayfalandırma" : "Personnel pagination"}
            >
              <ul>

                {currentPage > 1 && (
                  <li>
                    <button
                      type="button"
                      aria-label={text.previous}
                      onClick={() => setPage(currentPage - 1)}
                    >
                      <i className="fa-solid fa-chevron-left" />
                    </button>
                  </li>
                )}

                {Array.from(
                  { length: totalPages },
                  (_, index) => index + 1,
                ).map((pageNumber) => (
                  <li
                    key={pageNumber}
                    className={
                      pageNumber === currentPage ? "active" : ""
                    }
                  >
                    <button
                      type="button"
                      aria-current={
                        pageNumber === currentPage ? "page" : undefined
                      }
                      onClick={() => setPage(pageNumber)}
                    >
                      {pageNumber}
                    </button>
                  </li>
                ))}

                {currentPage < totalPages && (
                  <li>
                    <button
                      type="button"
                      aria-label={text.next}
                      onClick={() => setPage(currentPage + 1)}
                    >
                      <i className="fa-solid fa-chevron-right" />
                    </button>
                  </li>
                )}

              </ul>
            </nav>

          </>
        )}

      </section>

      {/* ADD / EDIT MODAL */}

      {modalOpen && (
        <div
          className="personnel-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeModal();
            }
          }}
        >
          <section
            className="personnel-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="personnel-modal-title"
          >

            <div className="personnel-modal-heading">
              <h2 id="personnel-modal-title">
                <i
                  className={
                    editingPersonnel
                      ? "fa-solid fa-edit text-success"
                      : "fa-solid fa-user-plus text-primary"
                  }
                />

                {editingPersonnel ? text.editTitle : text.addTitle}
              </h2>

              <button
                type="button"
                aria-label={text.close}
                onClick={closeModal}
                disabled={saving || confirming}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="personnel-modal-body">

              <form onSubmit={handleSave}>

                <div className="personnel-form-section-label">
                  {text.formInfo}
                </div>

                <div className="personnel-autocomplete-field">
                  <label htmlFor="personnel-name">
                    {text.name}
                  </label>

                  <input
                    id="personnel-name"
                    className="personnel-name-input"
                    type="text"
                    value={name}
                    onKeyDown={(event) => {
  if (event.key === "ArrowDown" || event.key === "Enter") {
    event.preventDefault();
    document.getElementById("personnel-gender")?.focus();
  }
}}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={text.name}
                    minLength={2}
                    maxLength={150}
                    autoComplete="name"
                    required
                    autoFocus
                  />
                </div>

                <div className="personnel-form-row">

<AutocompleteField
  id="personnel-gender"
  label={text.gender}
  error={
    showFieldErrors && !genderId
      ? text.genderRequired
      : undefined
  }
  placeholder={text.select}
  selectedCode={genderId}
  options={genderOptions}
  noResults={text.noRecords}
  onSelect={setGenderId}
  onArrowDownWhenClosed={() =>
    document.getElementById("personnel-role")?.focus()
  }
  onArrowUpWhenClosed={() =>
    document.getElementById("personnel-name")?.focus()
  }
/>

<AutocompleteField
  id="personnel-role"
  label={text.assignedRole}
  error={
    showFieldErrors && !role
      ? text.roleRequired
      : undefined
  }
  placeholder={text.select}
  selectedCode={role}
  options={roleOptions}
  noResults={text.noRecords}
  onSelect={(value) =>
    setRole(value as PersonnelRole | "")
  }
  onArrowDownWhenClosed={() =>
    document.getElementById("personnel-submit")?.focus()
  }
  onArrowUpWhenClosed={() =>
    document.getElementById("personnel-gender")?.focus()
  }
/>

                </div>

                <div className="personnel-modal-actions">

                  <button
                    type="button"
                    className="personnel-secondary-button"
                    onClick={closeModal}
                    disabled={saving || confirming}
                  >
                    {text.cancel}
                  </button>

<button
  id="personnel-submit"
  type="submit"
  className={`personnel-primary-button ${
    editingPersonnel ? "success" : ""
  }`}
                    disabled={saving || confirming}
                  >
                    {saving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin" />
                        {text.processing}
                      </>
                    ) : (
                      editingPersonnel ? text.update : text.save
                    )}
                  </button>

                </div>

              </form>

            </div>

          </section>
        </div>
      )}

      {/* CONFIRMATION MODAL */}

      {pendingConfirmation && (
        <div
          className="personnel-modal-backdrop personnel-confirm-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !confirming) {
              setPendingConfirmation(null);
            }
          }}
        >
          <section
            className="personnel-confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="personnel-confirm-title"
            aria-describedby="personnel-confirm-description"
          >

            <div
              className={`personnel-confirm-icon ${
                pendingConfirmation.kind === "update"
                  ? "success"
                  : "danger"
              }`}
            >
              <i
                className={
                  pendingConfirmation.kind === "update"
                    ? "fa-solid fa-circle-question"
                    : "fa-solid fa-exclamation-circle"
                }
              />
            </div>

            <h2 id="personnel-confirm-title">
              {confirmationTitle}
            </h2>

            <p id="personnel-confirm-description">
              {confirmationDescription}
            </p>

            <div className="personnel-confirm-actions">

              <button
                type="button"
                className="personnel-secondary-button"
                onClick={() => setPendingConfirmation(null)}
                disabled={confirming}
              >
                {text.cancel}
              </button>

              <button
                type="button"
                className={
                  pendingConfirmation.kind === "update"
                    ? "personnel-confirm-update-button"
                    : "personnel-danger-button"
                }
                onClick={() => void handleConfirmAction()}
                disabled={confirming}
              >
                {confirming ? (
                  <>
                    <i className="fa-solid fa-spinner fa-spin" />
                    {text.processing}
                  </>
                ) : (
                  confirmationButton
                )}
              </button>

            </div>

          </section>
        </div>
      )}

      {/* PROFILE OFFCANVAS */}

      {selectedPersonnel && (
        <div
          className="personnel-profile-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeProfile();
            }
          }}
        >
          <aside
            className="personnel-profile"
            role="dialog"
            aria-modal="true"
            aria-labelledby="personnel-profile-name"
          >

            <button
              type="button"
              className="personnel-profile-close"
              aria-label={text.close}
              onClick={closeProfile}
            >
              <i className="fa-solid fa-xmark" />
            </button>

            <div className="personnel-profile-header-bg">
              <span className="personnel-profile-role-badge">
                {selectedPersonnel.role === "Pilot"
                  ? text.pilot
                  : text.cabinRole}
              </span>
            </div>

            <div className="personnel-profile-avatar-wrapper">

              <div
                className={`personnel-profile-avatar ${getPersonnelIconColorClass(
                  selectedPersonnel.genderId,
                )}`}
              >
<i
  className={getPersonnelIcon(
    selectedPersonnel.role,
    selectedPersonnel.genderId,
  )}
/>
              </div>

              <div
                className={`personnel-profile-gender ${
                  selectedPersonnel.genderId === genderCodes.male
                    ? "male"
                    : "female"
                }`}
              >
                <i
                  className={
                    selectedPersonnel.genderId === genderCodes.male
                      ? "fa-solid fa-mars"
                      : "fa-solid fa-venus"
                  }
                />
              </div>

            </div>

            <div className="personnel-profile-identity">
              <h2 id="personnel-profile-name">
                {selectedPersonnel.name}
              </h2>

              <p>
  {language === "tr" ? "Personel No" : "Employee No"}:{" "}
  {formatPersonnelNumber(selectedPersonnel.personnelNumber)}
</p>

              <span
                className={`personnel-profile-status ${
                  selectedPersonnel.fatiguePoint >= 80
                    ? "danger"
                    : selectedPersonnel.fatiguePoint >= 50
                      ? "warning"
                      : "success"
                }`}
              >
                {isAvailable(selectedPersonnel.status)
                  ? text.availableStatus
                  : selectedPersonnel.status === "Yorgun"
                    ? text.tiredStatus
                    : selectedPersonnel.status}
              </span>
            </div>

            <div className="personnel-profile-summary">

              <h3>{text.profileSummary}</h3>

              <div className="personnel-profile-stats">

                <div className="personnel-profile-stat">
                  <i className="fa-solid fa-plane-departure" />
                  <strong>
                    {Number(
                      selectedPersonnel.dailyFlightHours || 0,
                    ).toFixed(1)}
                  </strong>
                  <span>{text.activeFlight}</span>
                </div>

                <div className="personnel-profile-stat">
                  <i className="fa-solid fa-battery-half fatigue-icon" />
                  <strong>
                    %{Math.round(selectedPersonnel.fatiguePoint || 0)}
                  </strong>
                  <span>{text.fatigueIndex}</span>
                </div>

              </div>

            </div>

            <div className="personnel-profile-history">

              <h3>{text.recentFlights}</h3>

              <div className="personnel-profile-history-box">

                {historyLoading ? (
                  <div className="personnel-profile-empty">
                    <i className="fa-solid fa-spinner fa-spin" />
                  </div>
                ) : historyError ? (
                  <div className="personnel-profile-empty error">
                    {historyError}
                  </div>
                ) : history.length === 0 ? (
                  <div className="personnel-profile-empty">
                    <i className="fa-solid fa-plane-slash" />
                    <span>{text.noFlightRecord}</span>
                  </div>
                ) : (
                  history.slice(0, 5).map((flight) => (
                    <article
                      className="personnel-timeline-item"
                      key={flight.id}
                    >

                      <div className="personnel-timeline-heading">
                        <strong>{flight.flightNo}</strong>

                        <span
                          className={`personnel-flight-status ${getFlightStatusClass(
                            flight.status,
                          )}`}
                        >
                          {getFlightStatus(flight.status, language)}
                        </span>
                      </div>

                      <div className="personnel-timeline-details">

                        <span>
                          <i className="fa-solid fa-location-dot" />
                          {flight.route}
                        </span>

                        <span>
                          <i className="fa-regular fa-calendar" />
                          {formatDate(flight.departureDate, language)}
                          {" | "}
                          {flight.departureTime}
                        </span>

                      </div>

                    </article>
                  ))
                )}

              </div>

            </div>

          </aside>
        </div>
      )}

    </div>
  );
}

export default PersonnelPlanningPage;
