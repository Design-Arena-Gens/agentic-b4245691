import { Sector } from "@/types/guest";

export const SECTOR_COLORS: Record<Sector, string> = {
  Politique: "#ef4444",
  Géopolitique: "#f97316",
  Économie: "#22c55e",
  Société: "#6366f1",
  Culture: "#ec4899",
  Sport: "#14b8a6",
  Technologie: "#3b82f6",
  Environnement: "#84cc16",
};

export const FORMATS: Array<
  "Interview" | "Débat" | "Chronique" | "Reportage" | "Table ronde"
> = ["Interview", "Débat", "Chronique", "Reportage", "Table ronde"];
