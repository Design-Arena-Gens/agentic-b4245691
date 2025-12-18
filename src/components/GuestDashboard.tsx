"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  Download,
  Filter,
  LineChart,
  ListFilter,
  Plus,
  Search,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
  XAxis,
  YAxis,
} from "recharts";
import clsx from "clsx";

import { SAMPLE_GUESTS, ALL_SECTORS } from "@/data/sampleGuests";
import { applyGuestFilters } from "@/lib/filters";
import {
  buildFormatBreakdown,
  buildSectorDistribution,
  buildWeeklyTrend,
  summarizeAllGuests,
} from "@/lib/statistics";
import {
  buildExternalSearchSuggestions,
  recommendGuests,
} from "@/lib/recommendations";
import { FORMATS, SECTOR_COLORS } from "@/lib/constants";
import {
  AuditEntry,
  FiltersState,
  Guest,
  GuestAppearance,
  Role,
  Sector,
} from "@/types/guest";

type ExportFormat = "csv" | "xlsx";

const initialFilters: FiltersState = {
  recherche: "",
  secteurs: [],
  statuts: [],
  formats: [],
  dateDebut: undefined,
  dateFin: undefined,
  minPassages: undefined,
  maxPassages: undefined,
};

const tonalites = [
  { label: "Analytique", value: "Analytique" },
  { label: "Terrain / témoignage", value: "Terrain" },
  { label: "Prospective", value: "Prospective" },
  { label: "Contrepoint / débat", value: "Contrepoint" },
];

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

const sortAppearancesDesc = (appearances: GuestAppearance[]) =>
  appearances
    .slice()
    .sort(
      (a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime(),
    );

const duplicateKey = (guest: Guest) =>
  `${guest.nom.toLowerCase()}::${guest.prenom.toLowerCase()}::${guest.organisation.toLowerCase()}`;

const MIN_FIELDS: Array<keyof Guest> = [
  "nom",
  "prenom",
  "statut",
  "organisation",
  "fonction",
  "bio",
];

const defaultFilters: FiltersState = { ...initialFilters };

const createEmptyGuest = (): Guest => ({
  id: crypto.randomUUID(),
  nom: "",
  prenom: "",
  statut: "",
  organisation: "",
  fonction: "",
  bio: "",
  secteurs: [],
  notes: "",
  liens: [],
  historique: [],
});

const createAuditEntry = (
  role: Role,
  action: string,
  details: string,
): AuditEntry => ({
  id: crypto.randomUUID(),
  auteur: role,
  action,
  details,
  horodatage: new Date().toISOString(),
});

const formatDateLabel = (date: string) => {
  try {
    return format(parseISO(date), "dd MMM yyyy", { locale: fr });
  } catch {
    return date;
  }
};

const parseSecteursFromString = (value: string): Sector[] => {
  const normalized = value
    .split(/[,;/]+/)
    .map((item) => capitalize(item.trim()))
    .filter(Boolean);

  const sectors = new Set<Sector>();
  normalized.forEach((item) => {
    const match = ALL_SECTORS.find(
      (sector) =>
        sector.toLowerCase() === item.toLowerCase() ||
        sector.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase() ===
          item
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, "")
            .toLowerCase(),
    );
    if (match) {
      sectors.add(match);
    }
  });
  return Array.from(sectors);
};

interface ImportGuestsModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (payload: {
    imported: Guest[];
    duplicates: Guest[];
    errors: string[];
  }) => void;
  existingGuests: Guest[];
}

const ImportGuestsModal = ({
  open,
  onClose,
  onImport,
  existingGuests,
}: ImportGuestsModalProps) => {
  const [rawColumns, setRawColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [step, setStep] = useState<"upload" | "mapping" | "resume">("upload");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<{
    imported: Guest[];
    duplicates: Guest[];
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setRawColumns([]);
      setRows([]);
      setErrors([]);
      setStep("upload");
      setMapping({});
      setSummary(null);
    }
  }, [open]);

  const handleFile = async (file: File) => {
    setIsParsing(true);
    setErrors([]);
    try {
      const XLSX = await import("xlsx");
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
        defval: "",
      });

      if (!json.length) {
        setErrors(["Le fichier ne contient aucune donnée."]);
        setIsParsing(false);
        return;
      }

      const columns = Object.keys(json[0]);
      setRawColumns(columns);
      setRows(json);
      const autoMapping: Record<string, string> = {};
      MIN_FIELDS.forEach((field) => {
        const auto = columns.find(
          (col) =>
            col.toLowerCase().includes(field.toLowerCase()) ||
            col
              .normalize("NFD")
              .replace(/\p{Diacritic}/gu, "")
              .toLowerCase()
              .includes(
                field.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase(),
              ),
        );
        if (auto) {
          autoMapping[field] = auto;
        }
      });
      setMapping(autoMapping);
      setStep("mapping");
    } catch (error) {
      console.error(error);
      setErrors([
        "Impossible de lire le fichier. Vérifiez qu'il s'agit d'un .xlsx ou .xls valide.",
      ]);
    } finally {
      setIsParsing(false);
    }
  };

  const handleImport = () => {
    const localErrors: string[] = [];
    MIN_FIELDS.forEach((field) => {
      if (!mapping[field]) {
        localErrors.push(`Associez la colonne correspondant au champ « ${field} ».`);
      }
    });

    if (localErrors.length) {
      setErrors(localErrors);
      return;
    }

    const imported: Guest[] = [];
    const duplicates: Guest[] = [];
    const existingKeys = new Set(existingGuests.map(duplicateKey));

    rows.forEach((row) => {
      const secteursValue = String(row[mapping.secteurs ?? ""] ?? "");
      const secteurs = mapping.secteurs ? parseSecteursFromString(secteursValue) : [];

      const guest: Guest = {
        id: crypto.randomUUID(),
        nom: String(row[mapping.nom]).trim(),
        prenom: String(row[mapping.prenom]).trim(),
        statut: String(row[mapping.statut]).trim(),
        organisation: String(row[mapping.organisation]).trim(),
        fonction: String(row[mapping.fonction]).trim(),
        bio: String(row[mapping.bio]).trim(),
        secteurs,
        notes: mapping.notes ? String(row[mapping.notes]).trim() : "",
        disponibilites: mapping.disponibilites
          ? String(row[mapping.disponibilites]).trim()
          : undefined,
        liens: [],
        historique: [],
      };

      if (mapping.liens) {
        const rawLinks = String(row[mapping.liens])
          .split(/[\n;]+/)
          .map((item) => item.trim())
          .filter(Boolean);
        guest.liens = rawLinks.map((item, index) => {
          const [label, url] = item.split("|").map((value) => value.trim());
          return {
            id: crypto.randomUUID(),
            label: label || `Lien ${index + 1}`,
            url: url ?? label,
          };
        });
      }

      if (mapping.historique) {
        const rawHistory = String(row[mapping.historique])
          .split(/[\n;]+/)
          .map((item) => item.trim())
          .filter(Boolean);
        guest.historique = rawHistory
          .map((item) => {
            const [date, emission, sujet, formatValue, secteursValueHistory] =
              item.split("|").map((value) => value.trim());
            if (!date) return undefined;
            const secteurList = secteursValueHistory
              ? parseSecteursFromString(secteursValueHistory)
              : secteurs;
            const formatCandidate = FORMATS.find(
              (f) => f.toLowerCase() === formatValue?.toLowerCase(),
            );
            return {
              id: crypto.randomUUID(),
              date: new Date(date).toISOString(),
              emission: emission || "Émission",
              sujet: sujet || "",
              format: formatCandidate ?? "Interview",
              secteurs: secteurList.length ? secteurList : secteurs,
            } as GuestAppearance;
          })
          .filter(Boolean) as GuestAppearance[];
      }

      if (existingKeys.has(duplicateKey(guest))) {
        duplicates.push(guest);
      } else {
        imported.push(guest);
      }
    });

    setSummary({ imported, duplicates });
    onImport({ imported, duplicates, errors: [] });
    setErrors([]);
    setStep("resume");
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
      <div className="relative flex h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
        <button
          type="button"
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 shadow-sm transition hover:bg-neutral-100"
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex-1 overflow-y-auto p-8">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
              <Upload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-neutral-900">
                Importer des invités depuis Excel
              </h2>
              <p className="text-sm text-neutral-500">
                Mapper les colonnes, détecter les doublons et ajouter les profils à la base.
              </p>
            </div>
          </div>

          {step === "upload" && (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/80 p-10 text-center">
              <p className="mb-4 text-base text-neutral-600">
                Glissez-déposez un fichier .xlsx ou cliquez pour sélectionner un fichier.
              </p>
              <label className="inline-flex cursor-pointer items-center justify-center rounded-full bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-700">
                <input
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void handleFile(file);
                    }
                  }}
                />
                Sélectionner un fichier
              </label>
              {isParsing && (
                <p className="mt-4 text-sm text-neutral-500">
                  Lecture du fichier en cours...
                </p>
              )}
            </div>
          )}

          {step === "mapping" && (
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-neutral-900">
                  Associer les colonnes
                </h3>
                <p className="text-sm text-neutral-500">
                  Reliez chaque champ requis à son équivalent dans votre fichier.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {[
                  { key: "nom", label: "Nom" },
                  { key: "prenom", label: "Prénom" },
                  { key: "statut", label: "Statut" },
                  { key: "organisation", label: "Organisation" },
                  { key: "fonction", label: "Fonction" },
                  { key: "bio", label: "Bio / Présentation" },
                  { key: "secteurs", label: "Secteur(s) d’expertise" },
                  { key: "notes", label: "Notes internes (optionnel)" },
                  { key: "liens", label: "Liens (optionnel)" },
                  { key: "historique", label: "Historique (optionnel)" },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex flex-col gap-1 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm"
                  >
                    <span className="text-sm font-semibold text-neutral-800">
                      {item.label}
                      {MIN_FIELDS.includes(item.key as keyof Guest) && (
                        <span className="ml-1 text-xs font-medium text-indigo-600">
                          requis
                        </span>
                      )}
                    </span>
                    <select
                      className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                      value={mapping[item.key] ?? ""}
                      onChange={(event) =>
                        setMapping((prev) => ({
                          ...prev,
                          [item.key]: event.target.value,
                        }))
                      }
                    >
                      <option value="">Ignorer</option>
                      {rawColumns.map((column) => (
                        <option key={column} value={column}>
                          {column}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:bg-indigo-700"
                onClick={handleImport}
              >
                <Sparkles className="h-4 w-4" />
                Générer l’aperçu de l’import
              </button>
            </div>
          )}

          {step === "resume" && summary && (
            <div className="space-y-6">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50/60 p-6">
                <h3 className="text-lg font-semibold text-neutral-900">
                  Résumé de l’import
                </h3>
                <p className="text-sm text-neutral-500">
                  Résultat de l’opération. Les doublons sont ignorés automatiquement.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-xl bg-white p-4 shadow-sm">
                    <p className="text-sm text-neutral-500">Profils importés</p>
                    <p className="text-2xl font-semibold text-indigo-600">
                      {summary.imported.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-4 shadow-sm">
                    <p className="text-sm text-neutral-500">Doublons détectés</p>
                    <p className="text-2xl font-semibold text-amber-600">
                      {summary.duplicates.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-4 shadow-sm">
                    <p className="text-sm text-neutral-500">Lignes analysées</p>
                    <p className="text-2xl font-semibold text-neutral-900">
                      {rows.length}
                    </p>
                  </div>
                </div>
              </div>

              {summary.duplicates.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-semibold text-amber-700">
                    Doublons repérés — à vérifier
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-700">
                    {summary.duplicates.slice(0, 5).map((guest) => (
                      <li key={guest.id}>
                        {guest.prenom} {guest.nom} — {guest.organisation}
                      </li>
                    ))}
                    {summary.duplicates.length > 5 && (
                      <li className="font-medium">
                        + {summary.duplicates.length - 5} autres
                      </li>
                    )}
                  </ul>
                </div>
              )}

              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-neutral-900/20 transition hover:bg-neutral-700"
                onClick={onClose}
              >
                Terminer
              </button>
            </div>
          )}

          {errors.length > 0 && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-700">
                Problèmes détectés
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-600">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface GuestDetailPanelProps {
  guest: Guest | null;
  onClose: () => void;
  onSave: (guest: Guest) => void;
  onAddAppearance: (guestId: string, appearance: GuestAppearance) => void;
  canEdit: boolean;
  role: Role;
}

const GuestDetailPanel = ({
  guest,
  onClose,
  onSave,
  onAddAppearance,
  canEdit,
  role,
}: GuestDetailPanelProps) => {
  const [localGuest, setLocalGuest] = useState<Guest | null>(guest);
  const [isDirty, setIsDirty] = useState(false);
  const [linkDraft, setLinkDraft] = useState<{ label: string; url: string }>({
    label: "",
    url: "",
  });
  const [appearanceDraft, setAppearanceDraft] = useState<{
    date: string;
    emission: string;
    sujet: string;
    format: GuestAppearance["format"];
    secteurs: Sector[];
  }>({
    date: "",
    emission: "",
    sujet: "",
    format: "Interview",
    secteurs: [],
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset local editable snapshot when l’invité sélectionné change
    setLocalGuest(guest);
    setIsDirty(false);
  }, [guest]);

  if (!guest || !localGuest) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center text-neutral-500">
        <Users className="mb-3 h-8 w-8 opacity-60" />
        <p className="font-medium">Sélectionnez un invité pour afficher sa fiche.</p>
      </div>
    );
  }

  const toggleSector = (sector: Sector) => {
    if (!canEdit) return;
    setIsDirty(true);
    setLocalGuest((prev) => {
      if (!prev) return prev;
      const hasSector = prev.secteurs.includes(sector);
      return {
        ...prev,
        secteurs: hasSector
          ? prev.secteurs.filter((item) => item !== sector)
          : [...prev.secteurs, sector],
      };
    });
  };

  const handleFieldChange = (field: keyof Guest, value: string) => {
    if (!canEdit) return;
    setIsDirty(true);
    setLocalGuest((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const handleLinkAdd = () => {
    if (!canEdit || !linkDraft.url.trim()) return;
    setIsDirty(true);
    setLocalGuest((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        liens: [
          ...prev.liens,
          {
            id: crypto.randomUUID(),
            label: linkDraft.label || "Lien",
            url: linkDraft.url,
          },
        ],
      };
    });
    setLinkDraft({ label: "", url: "" });
  };

  const handleLinkRemove = (linkId: string) => {
    if (!canEdit) return;
    setIsDirty(true);
    setLocalGuest((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        liens: prev.liens.filter((link) => link.id !== linkId),
      };
    });
  };

  const handleSave = () => {
    if (!canEdit || !localGuest) return;
    onSave({ ...localGuest });
    setIsDirty(false);
  };

  const handleAddAppearance = () => {
    if (!canEdit || !appearanceDraft.date) return;
    const newAppearance: GuestAppearance = {
      id: crypto.randomUUID(),
      date: new Date(appearanceDraft.date).toISOString(),
      emission: appearanceDraft.emission || "Émission spéciale",
      sujet: appearanceDraft.sujet || "",
      format: appearanceDraft.format,
      secteurs:
        appearanceDraft.secteurs.length > 0
          ? appearanceDraft.secteurs
          : guest.secteurs,
    };
    onAddAppearance(guest.id, newAppearance);
    setAppearanceDraft({
      date: "",
      emission: "",
      sujet: "",
      format: "Interview",
      secteurs: [],
    });
  };

  const appearanceByDate = sortAppearancesDesc(guest.historique);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-neutral-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-4 border-b border-neutral-200 p-6">
        <div>
          <p className="text-sm font-medium uppercase tracking-wide text-indigo-500">
            Profil invité
          </p>
          <h2 className="mt-2 text-2xl font-semibold text-neutral-900">
            {guest.prenom} {guest.nom}
          </h2>
          <p className="text-sm text-neutral-500">
            {guest.fonction} — {guest.organisation}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs font-medium text-neutral-700">
            Rôle&nbsp;: {role}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 transition hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto p-6">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Statut</h3>
          <input
            type="text"
            value={localGuest.statut}
            onChange={(event) => handleFieldChange("statut", event.target.value)}
            disabled={!canEdit}
            className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm shadow-inner focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-neutral-100"
          />
        </div>

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">
            Organisation & fonction
          </h3>
          <div className="mt-2 grid grid-cols-1 gap-3">
            <input
              type="text"
              value={localGuest.organisation}
              onChange={(event) =>
                handleFieldChange("organisation", event.target.value)
              }
              disabled={!canEdit}
              placeholder="Organisation"
              className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-neutral-100"
            />
            <input
              type="text"
              value={localGuest.fonction}
              onChange={(event) => handleFieldChange("fonction", event.target.value)}
              disabled={!canEdit}
              placeholder="Fonction"
              className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-neutral-100"
            />
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">
            Secteur(s) d’expertise
          </h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {ALL_SECTORS.map((sector) => {
              const isActive = localGuest.secteurs.includes(sector);
              return (
                <button
                  key={sector}
                  type="button"
                  onClick={() => toggleSector(sector)}
                  className={clsx(
                    "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold transition",
                    isActive
                      ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                      : "border border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100",
                    !canEdit && "cursor-not-allowed opacity-60",
                  )}
                >
                  <span
                    className="mr-2 h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: SECTOR_COLORS[sector] }}
                  />
                  {sector}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Bio</h3>
          <textarea
            value={localGuest.bio}
            onChange={(event) => handleFieldChange("bio", event.target.value)}
            disabled={!canEdit}
            rows={3}
            className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-neutral-100"
          />
        </div>

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Notes internes</h3>
          <textarea
            value={localGuest.notes ?? ""}
            onChange={(event) => handleFieldChange("notes", event.target.value)}
            disabled={!canEdit}
            rows={2}
            className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-neutral-100"
          />
        </div>

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Liens</h3>
          <div className="mt-2 space-y-2">
            {localGuest.liens.map((link) => (
              <div
                key={link.id}
                className="flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm"
              >
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate font-medium text-indigo-600 hover:underline"
                >
                  {link.label}
                </a>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => handleLinkRemove(link.id)}
                    className="text-neutral-400 transition hover:text-red-500"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {canEdit && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-center">
                <input
                  type="text"
                  placeholder="Label"
                  value={linkDraft.label}
                  onChange={(event) =>
                    setLinkDraft((prev) => ({ ...prev, label: event.target.value }))
                  }
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                <input
                  type="url"
                  placeholder="https://"
                  value={linkDraft.url}
                  onChange={(event) =>
                    setLinkDraft((prev) => ({ ...prev, url: event.target.value }))
                  }
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={handleLinkAdd}
                  className="inline-flex items-center justify-center rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-neutral-700"
                >
                  Ajouter le lien
                </button>
              </div>
            )}
          </div>
        </div>

        {canEdit && (
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
            <h3 className="text-sm font-semibold text-neutral-900">
              Ajouter un passage
            </h3>

            <div className="mt-3 grid grid-cols-1 gap-3">
              <input
                type="date"
                value={appearanceDraft.date}
                onChange={(event) =>
                  setAppearanceDraft((prev) => ({ ...prev, date: event.target.value }))
                }
                className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <input
                type="text"
                placeholder="Émission"
                value={appearanceDraft.emission}
                onChange={(event) =>
                  setAppearanceDraft((prev) => ({
                    ...prev,
                    emission: event.target.value,
                  }))
                }
                className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <input
                type="text"
                placeholder="Sujet / angle"
                value={appearanceDraft.sujet}
                onChange={(event) =>
                  setAppearanceDraft((prev) => ({
                    ...prev,
                    sujet: event.target.value,
                  }))
                }
                className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={appearanceDraft.format}
                  onChange={(event) =>
                    setAppearanceDraft((prev) => ({
                      ...prev,
                      format: event.target.value as GuestAppearance["format"],
                    }))
                  }
                  className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {FORMATS.map((formatOption) => (
                    <option key={formatOption} value={formatOption}>
                      {formatOption}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-2">
                  {ALL_SECTORS.map((sector) => {
                    const isActive = appearanceDraft.secteurs.includes(sector);
                    return (
                      <button
                        key={sector}
                        type="button"
                        onClick={() =>
                          setAppearanceDraft((prev) => ({
                            ...prev,
                            secteurs: isActive
                              ? prev.secteurs.filter((item) => item !== sector)
                              : [...prev.secteurs, sector],
                          }))
                        }
                        className={clsx(
                          "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium transition",
                          isActive
                            ? "border-transparent bg-indigo-600 text-white"
                            : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
                        )}
                      >
                        {sector}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                className="inline-flex items-center justify-center rounded-full bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                onClick={handleAddAppearance}
              >
                <Plus className="mr-2 h-4 w-4" />
                Ajouter au suivi
              </button>
            </div>
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Historique</h3>
          <div className="mt-3 space-y-3">
            {appearanceByDate.map((appearance) => (
              <div
                key={appearance.id}
                className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-neutral-900">
                    {appearance.emission}
                  </span>
                  <span className="text-neutral-500">
                    {formatDateLabel(appearance.date)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-neutral-600">{appearance.sujet}</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                    {appearance.format}
                  </span>
                  {appearance.secteurs.map((sector) => (
                    <span
                      key={sector}
                      className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium text-white"
                      style={{ backgroundColor: SECTOR_COLORS[sector] }}
                    >
                      {sector}
                    </span>
                  ))}
                </div>
              </div>
            ))}
            {appearanceByDate.length === 0 && (
              <p className="text-sm text-neutral-500">
                Aucun passage enregistré pour les filtres actuels.
              </p>
            )}
          </div>
        </div>
      </div>

      {canEdit && (
        <div className="flex items-center justify-between gap-4 border-t border-neutral-200 bg-neutral-50 px-6 py-4">
          <div className="text-xs text-neutral-500">
            {isDirty
              ? "Modifications non enregistrées"
              : "Dernières informations sauvegardées"}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-full border border-transparent px-4 py-2 text-sm font-medium text-neutral-600 transition hover:bg-neutral-200"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={!isDirty}
              onClick={handleSave}
              className="inline-flex items-center justify-center rounded-full bg-neutral-900 px-5 py-2 text-sm font-semibold text-white shadow hover:bg-neutral-700 disabled:cursor-not-allowed disabled:bg-neutral-300"
            >
              Enregistrer
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const DownloadButton = ({
  format,
  onClick,
}: {
  format: ExportFormat;
  onClick: (format: ExportFormat) => void;
}) => (
  <button
    type="button"
    onClick={() => onClick(format)}
    className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 shadow-sm transition hover:border-neutral-300 hover:bg-neutral-100"
  >
    <Download className="h-4 w-4" />
    Export {format.toUpperCase()}
  </button>
);

const MetricCard = ({
  label,
  value,
  delta,
  deltaLabel,
  icon,
  colorClass,
}: {
  label: string;
  value: string | number;
  delta?: string;
  deltaLabel?: string;
  icon: ReactNode;
  colorClass: string;
}) => (
  <div className={clsx("relative overflow-hidden rounded-2xl p-6", colorClass)}>
    <div className="absolute right-6 top-6 opacity-40">{icon}</div>
    <p className="text-sm font-medium text-white/80">{label}</p>
    <p className="mt-2 text-3xl font-semibold text-white">{value}</p>
    {delta && (
      <p className="mt-2 text-xs font-medium text-white/70">
        {delta} {deltaLabel ? `— ${deltaLabel}` : ""}
      </p>
    )}
  </div>
);

const GuestDashboard = () => {
  const [role, setRole] = useState<Role>("Journaliste");
  const [filters, setFilters] = useState<FiltersState>(defaultFilters);
  const [guests, setGuests] = useState<Guest[]>(SAMPLE_GUESTS);
  const [selectedGuestId, setSelectedGuestId] = useState<string | null>(null);
  const [auditTrail, setAuditTrail] = useState<AuditEntry[]>(() => [
    createAuditEntry(
      "Administrateur",
      "Import initial",
      "Import de 4 profils depuis Excel le 5 mars 2025.",
    ),
  ]);
  const [aiForm, setAiForm] = useState<{
    sujet: string;
    secteur?: Sector;
    format?: GuestAppearance["format"];
    tonalite: string;
  }>({
    sujet: "",
    secteur: undefined,
    format: undefined,
    tonalite: "Analytique",
  });
  const [importOpen, setImportOpen] = useState(false);

  const filteredGuests = useMemo(
    () => applyGuestFilters(guests, filters),
    [guests, filters],
  );

  const stats = useMemo(
    () => summarizeAllGuests(filteredGuests),
    [filteredGuests],
  );

  const totals = useMemo(() => {
    const totalInvites = filteredGuests.length;
    const totalPassages = stats.reduce((acc, item) => acc + item.total, 0);
    const thisWeek = stats.reduce((acc, item) => acc + item.thisWeek, 0);
    const thisMonth = stats.reduce((acc, item) => acc + item.thisMonth, 0);
    const thisYear = stats.reduce((acc, item) => acc + item.thisYear, 0);
    return {
      totalInvites,
      totalPassages,
      thisWeek,
      thisMonth,
      thisYear,
    };
  }, [filteredGuests.length, stats]);

  const sectorDistribution = useMemo(
    () => buildSectorDistribution(filteredGuests),
    [filteredGuests],
  );

  const sectorChartData = useMemo(
    () =>
      sectorDistribution.map((item) => ({
        secteur: item.secteur,
        passages: item.passages,
        couleur: item.couleur,
      })),
    [sectorDistribution],
  );

  const weeklyTrend = useMemo(
    () => buildWeeklyTrend(filteredGuests),
    [filteredGuests],
  );

  const formatBreakdown = useMemo(
    () => buildFormatBreakdown(filteredGuests),
    [filteredGuests],
  );

  const selectedGuest = useMemo(
    () => guests.find((guest) => guest.id === selectedGuestId) ?? null,
    [guests, selectedGuestId],
  );

  const statusOptions = useMemo(
    () => Array.from(new Set(guests.map((guest) => guest.statut))).sort(),
    [guests],
  );

  const aiRecommendations = useMemo(() => {
    if (!aiForm.sujet.trim()) return [];
    return recommendGuests(guests, {
      sujet: aiForm.sujet,
      secteur: aiForm.secteur,
      format: aiForm.format,
      tonalite: aiForm.tonalite as never,
    });
  }, [aiForm, guests]);

  const externalKeywords = useMemo(() => {
    if (!aiForm.sujet.trim()) return [];
    return buildExternalSearchSuggestions({
      sujet: aiForm.sujet,
      secteur: aiForm.secteur,
      format: aiForm.format,
      tonalite: aiForm.tonalite as never,
    });
  }, [aiForm]);

  const canEdit = role !== "Journaliste";

  const pushAudit = (entry: AuditEntry) => {
    setAuditTrail((prev) =>
      [entry, ...prev].slice(0, 50), // keep last 50 entries
    );
  };

  const handleGuestSave = (updatedGuest: Guest) => {
    setGuests((prev) =>
      prev.map((guest) => (guest.id === updatedGuest.id ? updatedGuest : guest)),
    );
    pushAudit(
      createAuditEntry(
        role,
        "Mise à jour de fiche",
        `${updatedGuest.prenom} ${updatedGuest.nom} (${updatedGuest.organisation})`,
      ),
    );
  };

  const handleAddAppearance = (guestId: string, appearance: GuestAppearance) => {
    setGuests((prev) =>
      prev.map((guest) =>
        guest.id === guestId
          ? {
              ...guest,
              historique: sortAppearancesDesc([...guest.historique, appearance]),
            }
          : guest,
      ),
    );
    const target = guests.find((guest) => guest.id === guestId);
    if (target) {
      pushAudit(
        createAuditEntry(
          role,
          "Nouveau passage enregistré",
          `${target.prenom} ${target.nom} — ${appearance.emission}`,
        ),
      );
    }
  };

  const handleNewGuest = () => {
    const newGuest = createEmptyGuest();
    setGuests((prev) => [newGuest, ...prev]);
    setSelectedGuestId(newGuest.id);
    pushAudit(
      createAuditEntry(role, "Création de fiche", "Nouveau profil invité vierge"),
    );
  };

  const handleImport = ({
    imported,
    duplicates,
  }: {
    imported: Guest[];
    duplicates: Guest[];
    errors: string[];
  }) => {
    if (imported.length > 0) {
      setGuests((prev) => [...imported, ...prev]);
      pushAudit(
        createAuditEntry(
          role,
          "Import Excel",
          `${imported.length} profils ajoutés (${duplicates.length} doublons ignorés)`,
        ),
      );
    } else {
      pushAudit(
        createAuditEntry(
          role,
          "Import Excel",
          `0 nouveau profil (doublons : ${duplicates.length})`,
        ),
      );
    }
  };

  const handleExport = async (formatType: ExportFormat) => {
    const XLSX = await import("xlsx");
    const dataset = guests.map((guest) => ({
      Nom: guest.nom,
      Prénom: guest.prenom,
      Statut: guest.statut,
      Organisation: guest.organisation,
      Fonction: guest.fonction,
      Secteurs: guest.secteurs.join(", "),
      Bio: guest.bio,
      Notes: guest.notes ?? "",
      Liens: guest.liens.map((link) => `${link.label} | ${link.url}`).join("\n"),
      Historique: guest.historique
        .map(
          (item) =>
            `${formatDateLabel(item.date)} | ${item.emission} | ${item.sujet} | ${item.format} | ${item.secteurs.join(", ")}`,
        )
        .join("\n"),
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataset);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Invités");

    if (formatType === "csv") {
      const csv = XLSX.utils.sheet_to_csv(worksheet, { FS: ";" });
      const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "base_invites.csv");
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } else {
      XLSX.writeFile(workbook, "base_invites.xlsx");
    }
    pushAudit(
      createAuditEntry(role, "Export de données", `Format ${formatType.toUpperCase()}`),
    );
  };

  useEffect(() => {
    if (!selectedGuestId) return;
    const ids = new Set(filteredGuests.map((guest) => guest.id));
    if (!ids.has(selectedGuestId)) {
      setSelectedGuestId(null);
    }
  }, [filteredGuests, selectedGuestId]);

  return (
    <div className="space-y-8 pb-16">
      <ImportGuestsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
        existingGuests={guests}
      />

      <header className="flex flex-col gap-6 rounded-3xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-500 p-8 text-white shadow-xl shadow-indigo-800/20 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <p className="text-sm uppercase tracking-[0.3em] text-white/70">
            Radio interne — Éditorial
          </p>
          <h1 className="text-3xl font-semibold">
            Hub Invités & Intelligence éditoriale
          </h1>
          <p className="max-w-xl text-sm text-white/80">
            Pilotez les profils, analysez la diversité des voix et trouvez rapidement le bon invité pour chaque émission.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex flex-col text-sm">
            <span className="text-white/70">Rôle connecté</span>
            <select
              value={role}
              onChange={(event) => {
                const newRole = event.target.value as Role;
                setRole(newRole);
                pushAudit(
                  createAuditEntry(newRole, "Changement de rôle", `Session en tant que ${newRole}`),
                );
              }}
              className="mt-1 rounded-full border border-white/30 bg-white/20 px-4 py-2 font-medium text-white shadow-inner backdrop-blur focus:border-white focus:outline-none"
            >
              <option>Journaliste</option>
              <option>Chef d’édition</option>
              <option>Administrateur</option>
            </select>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={handleNewGuest}
              className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-900/20 transition hover:bg-white/80"
            >
              <Plus className="h-4 w-4" />
              Nouvel invité
            </button>
          )}
        </div>
      </header>

      <section className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-neutral-900">
              Base d’invités
            </h2>
            <p className="text-sm text-neutral-500">
              Recherche intelligente, filtres avancés et statistiques en temps réel.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex items-center">
              <Search className="absolute left-3 h-4 w-4 text-neutral-400" />
              <input
                type="text"
                placeholder="Rechercher (nom, sujet, émission, secteur...)"
                value={filters.recherche}
                onChange={(event) =>
                  setFilters((prev) => ({ ...prev, recherche: event.target.value }))
                }
                className="w-full rounded-full border border-neutral-200 bg-neutral-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <button
              type="button"
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  secteurs: [],
                  statuts: [],
                  formats: [],
                  dateDebut: undefined,
                  dateFin: undefined,
                  minPassages: undefined,
                  maxPassages: undefined,
                }))
              }
              className="inline-flex items-center gap-2 rounded-full border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-600 hover:bg-neutral-100"
            >
              Réinitialiser
            </button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Secteurs
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {ALL_SECTORS.map((sector) => {
                const isSelected = filters.secteurs.includes(sector);
                return (
                  <button
                    key={sector}
                    type="button"
                    onClick={() =>
                      setFilters((prev) => {
                        const next = isSelected
                          ? prev.secteurs.filter((item) => item !== sector)
                          : [...prev.secteurs, sector];
                        return { ...prev, secteurs: next };
                      })
                    }
                    className={clsx(
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold transition",
                      isSelected
                        ? "border-transparent text-white shadow-sm"
                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
                    )}
                    style={
                      isSelected
                        ? { backgroundColor: SECTOR_COLORS[sector] }
                        : undefined
                    }
                  >
                    {sector}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Statuts
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {statusOptions.map((status) => {
                const isSelected = filters.statuts.includes(status);
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() =>
                      setFilters((prev) => {
                        const next = isSelected
                          ? prev.statuts.filter((item) => item !== status)
                          : [...prev.statuts, status];
                        return { ...prev, statuts: next };
                      })
                    }
                    className={clsx(
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold transition",
                      isSelected
                        ? "border-transparent bg-neutral-900 text-white shadow-sm"
                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
                    )}
                  >
                    {status}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Formats
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {FORMATS.map((formatOption) => {
                const isSelected = filters.formats.includes(formatOption);
                return (
                  <button
                    key={formatOption}
                    type="button"
                    onClick={() =>
                      setFilters((prev) => {
                        const next = isSelected
                          ? prev.formats.filter((item) => item !== formatOption)
                          : [...prev.formats, formatOption];
                        return { ...prev, formats: next };
                      })
                    }
                    className={clsx(
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold transition",
                      isSelected
                        ? "border-transparent bg-indigo-500 text-white shadow-sm"
                        : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100",
                    )}
                  >
                    {formatOption}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-neutral-50/80 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Fenêtre temporelle & volume
            </p>
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-medium text-neutral-500">
                  Du
                  <input
                    type="date"
                    value={filters.dateDebut ?? ""}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        dateDebut: event.target.value || undefined,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </label>
                <label className="text-xs font-medium text-neutral-500">
                  Au
                  <input
                    type="date"
                    value={filters.dateFin ?? ""}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        dateFin: event.target.value || undefined,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="text-xs font-medium text-neutral-500">
                  Min. passages
                  <input
                    type="number"
                    min={0}
                    value={filters.minPassages ?? ""}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        minPassages:
                          event.target.value === ""
                            ? undefined
                            : Number.parseInt(event.target.value, 10),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </label>
                <label className="text-xs font-medium text-neutral-500">
                  Max. passages
                  <input
                    type="number"
                    min={0}
                    value={filters.maxPassages ?? ""}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        maxPassages:
                          event.target.value === ""
                            ? undefined
                            : Number.parseInt(event.target.value, 10),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Invités filtrés"
            value={totals.totalInvites}
            delta={`${guests.length} au total`}
            colorClass="bg-indigo-500"
            icon={<Users className="h-10 w-10" />}
          />
          <MetricCard
            label="Passages (12 mois)"
            value={totals.thisYear}
            delta={`${totals.totalPassages} total historique`}
            colorClass="bg-purple-500"
            icon={<LineChart className="h-10 w-10" />}
          />
          <MetricCard
            label="Passages (30 jours)"
            value={totals.thisMonth}
            delta={`${totals.thisWeek} cette semaine`}
            colorClass="bg-rose-500"
            icon={<Sparkles className="h-10 w-10" />}
          />
          <MetricCard
            label="Formats couverts"
            value={formatBreakdown.filter((item) => item.passages > 0).length}
            delta={`${sectorDistribution.length} secteurs représentés`}
            colorClass="bg-sky-500"
            icon={<Filter className="h-10 w-10" />}
          />
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm xl:col-span-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">
                Volume de passages · 12 dernières semaines
              </h3>
              <span className="text-xs font-medium text-neutral-400">
                Inclus les filtres actifs
              </span>
            </div>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsLineChart data={weeklyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="semaine" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="passages"
                    stroke="#6366f1"
                    strokeWidth={3}
                    dot={{ r: 4, fill: "#4f46e5" }}
                  />
                </RechartsLineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-neutral-900">
              Répartition des secteurs
            </h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sectorChartData}
                    dataKey="passages"
                    nameKey="secteur"
                    innerRadius={50}
                    outerRadius={80}
                  >
                    {sectorChartData.map((entry) => (
                      <Cell
                        key={entry.secteur}
                        fill={entry.couleur}
                        stroke="transparent"
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm lg:col-span-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-neutral-900">
                Formats les plus utilisés
              </h3>
              <span className="text-xs font-medium text-neutral-400">
                Analyse sur la sélection courante
              </span>
            </div>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={formatBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="format" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="passages" fill="#ec4899" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-6 text-sm text-neutral-600">
            <h3 className="text-sm font-semibold text-neutral-900">
              Astuce éditoriale
            </h3>
            <p className="mt-3">
              Combinez les filtres secteur + format pour repérer les profils moins
              sollicités récemment et équilibrer vos émissions.
            </p>
            <p className="mt-3">
              Besoin d’un regard neuf ? Lancez le module IA plus bas avec votre
              sujet, le système suggère des profils internes et génère des pistes pour
              en trouver de nouveaux.
            </p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                Invités filtrés ({filteredGuests.length})
              </h2>
              <p className="text-xs text-neutral-500">
                Cliquez sur un profil pour ouvrir la fiche détaillée et l’historique
                complet.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-700 shadow-sm transition hover:bg-neutral-100"
              >
                <Upload className="h-4 w-4" />
                Import Excel
              </button>
              <DownloadButton format="csv" onClick={handleExport} />
              <DownloadButton format="xlsx" onClick={handleExport} />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-neutral-200 text-sm">
              <thead className="bg-neutral-50 text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-5 py-3 text-left">Invité</th>
                  <th className="px-5 py-3 text-left">Secteurs</th>
                  <th className="px-5 py-3 text-left">Organisation</th>
                  <th className="px-5 py-3 text-left">Passages</th>
                  <th className="px-5 py-3 text-left">Dernier passage</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredGuests.map((guest) => {
                  const stat = stats.find((item) => item.guestId === guest.id);
                  const lastAppearance = guest.historique[0];
                  return (
                    <tr
                      key={guest.id}
                      className={clsx(
                        "transition hover:bg-indigo-50/60",
                        selectedGuestId === guest.id && "bg-indigo-50/80",
                      )}
                    >
                      <td className="px-5 py-3">
                        <div className="font-semibold text-neutral-900">
                          {guest.prenom} {guest.nom}
                        </div>
                        <div className="text-xs text-neutral-500">{guest.statut}</div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {guest.secteurs.map((sector) => (
                            <span
                              key={sector}
                              className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                              style={{ backgroundColor: SECTOR_COLORS[sector] }}
                            >
                              {sector}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="text-sm font-medium text-neutral-800">
                          {guest.organisation}
                        </div>
                        <div className="text-xs text-neutral-500">{guest.fonction}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-neutral-500">
                        <div>
                          <span className="font-semibold text-neutral-900">
                            {stat?.total ?? guest.historique.length}
                          </span>{" "}
                          total
                        </div>
                        <div>{stat?.thisMonth ?? 0} sur 30 jours</div>
                        <div>{stat?.thisWeek ?? 0} cette semaine</div>
                      </td>
                      <td className="px-5 py-3 text-sm text-neutral-600">
                        {lastAppearance ? formatDateLabel(lastAppearance.date) : "—"}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => setSelectedGuestId(guest.id)}
                            className="inline-flex items-center gap-2 rounded-full border border-indigo-200 px-4 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50"
                          >
                            Consulter
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredGuests.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-8 text-center text-sm text-neutral-500"
                    >
                      Aucun invité ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-1">
          <GuestDetailPanel
            guest={selectedGuest}
            onClose={() => setSelectedGuestId(null)}
            onSave={handleGuestSave}
            onAddAppearance={handleAddAppearance}
            canEdit={canEdit}
            role={role}
          />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm lg:col-span-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                Assistant éditorial (IA)
              </h2>
              <p className="text-xs text-neutral-500">
                Décrivez votre angle, choisissez un secteur ou un format et obtenez des recommandations.
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="flex flex-col text-xs font-semibold text-neutral-600">
              Sujet / angle recherché
              <textarea
                value={aiForm.sujet}
                onChange={(event) =>
                  setAiForm((prev) => ({ ...prev, sujet: event.target.value }))
                }
                rows={3}
                className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                placeholder="Ex : transition énergétique des territoires ruraux"
              />
            </label>
            <div className="grid grid-cols-1 gap-3">
              <label className="text-xs font-semibold text-neutral-600">
                Secteur principal
                <select
                  value={aiForm.secteur ?? ""}
                  onChange={(event) =>
                    setAiForm((prev) => ({
                      ...prev,
                      secteur:
                        event.target.value === ""
                          ? undefined
                          : (event.target.value as Sector),
                    }))
                  }
                  className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="">Tous secteurs</option>
                  {ALL_SECTORS.map((sector) => (
                    <option key={sector} value={sector}>
                      {sector}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-neutral-600">
                Format cible
                <select
                  value={aiForm.format ?? ""}
                  onChange={(event) =>
                    setAiForm((prev) => ({
                      ...prev,
                      format:
                        event.target.value === ""
                          ? undefined
                          : (event.target.value as GuestAppearance["format"]),
                    }))
                  }
                  className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="">Tous formats</option>
                  {FORMATS.map((formatOption) => (
                    <option key={formatOption} value={formatOption}>
                      {formatOption}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-neutral-600">
                Tonalité souhaitée
                <select
                  value={aiForm.tonalite}
                  onChange={(event) =>
                    setAiForm((prev) => ({ ...prev, tonalite: event.target.value }))
                  }
                  className="mt-2 w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                >
                  {tonalites.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
              <h3 className="text-sm font-semibold text-neutral-900">
                Suggestions internes
              </h3>
              <p className="mt-1 text-xs text-neutral-500">
                Basées sur la base d’invités existante et l’historique de passages.
              </p>
              <div className="mt-3 space-y-3">
                {aiRecommendations.map((item) => (
                  <div
                    key={item.guest.id}
                    className="rounded-xl border border-neutral-200 bg-white p-3 text-xs shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-neutral-900">
                        {item.guest.prenom} {item.guest.nom}
                      </div>
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
                        score {item.score}
                      </span>
                    </div>
                    <p className="mt-1 text-neutral-600">{item.guest.statut}</p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] text-neutral-500">
                      {item.raisons.map((raison) => (
                        <li key={raison}>{raison}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="mt-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 px-3 py-1 text-[11px] font-semibold text-indigo-600 transition hover:bg-indigo-50"
                      onClick={() => setSelectedGuestId(item.guest.id)}
                    >
                      Ouvrir la fiche
                    </button>
                  </div>
                ))}
                {aiRecommendations.length === 0 && (
                  <p className="text-xs text-neutral-500">
                    Renseignez un sujet pour obtenir des suggestions de profils internes.
                  </p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
              <h3 className="text-sm font-semibold text-neutral-900">
                Trouver de nouveaux profils
              </h3>
              <p className="mt-1 text-xs text-neutral-500">
                Combinez ces mots-clés dans LinkedIn, Annuaire de la presse, moteurs de recherche ou réseaux professionnels.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {externalKeywords.map((keyword) => (
                  <span
                    key={keyword}
                    className="inline-flex items-center rounded-full border border-dashed border-indigo-300 bg-white px-3 py-1 text-[11px] font-semibold text-indigo-600"
                  >
                    {keyword}
                  </span>
                ))}
                {externalKeywords.length === 0 && (
                  <p className="text-xs text-neutral-500">
                    Ajoutez un angle pour générer une recherche guidée.
                  </p>
                )}
              </div>
              <div className="mt-4 rounded-2xl border border-neutral-200 bg-white p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Import manuel rapide
                </h4>
                <p className="mt-1 text-xs text-neutral-500">
                  Copiez les informations clés d’un profil externe identifié pour créer une fiche.
                </p>
                <button
                  type="button"
                  onClick={handleNewGuest}
                  className="mt-3 inline-flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-neutral-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ouvrir une fiche vierge
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-white">
              <ListFilter className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                Journal d’audit
              </h2>
              <p className="text-xs text-neutral-500">
                Historique des opérations sensibles : imports, modifications, exports.
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {auditTrail.map((entry) => (
              <div
                key={entry.id}
                className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-600"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-900">
                    {entry.action}
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    {formatDateLabel(entry.horodatage)}
                  </span>
                </div>
                <p className="mt-1 text-neutral-500">{entry.details}</p>
                <p className="mt-2 inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-neutral-500">
                  Rôle : {entry.auteur}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

export default GuestDashboard;
