export type Role = "Journaliste" | "Chef d’édition" | "Administrateur";

export type Sector =
  | "Politique"
  | "Géopolitique"
  | "Économie"
  | "Société"
  | "Culture"
  | "Sport"
  | "Technologie"
  | "Environnement";

export interface GuestLink {
  id: string;
  label: string;
  url: string;
}

export interface GuestAppearance {
  id: string;
  date: string;
  emission: string;
  sujet: string;
  format: "Interview" | "Débat" | "Chronique" | "Reportage" | "Table ronde";
  notes?: string;
  secteurs: Sector[];
}

export interface Guest {
  id: string;
  nom: string;
  prenom: string;
  statut: string;
  secteurs: Sector[];
  organisation: string;
  fonction: string;
  bio: string;
  liens: GuestLink[];
  notes?: string;
  historique: GuestAppearance[];
  tags?: string[];
  disponibilites?: string;
}

export interface AuditEntry {
  id: string;
  horodatage: string;
  auteur: Role;
  action: string;
  details: string;
}

export interface ImportMapping {
  field: keyof Omit<Guest, "historique" | "liens"> | "historique" | "liens";
  column: string;
}

export interface FiltersState {
  recherche: string;
  secteurs: Sector[];
  statuts: string[];
  formats: GuestAppearance["format"][];
  dateDebut?: string;
  dateFin?: string;
  minPassages?: number;
  maxPassages?: number;
}
