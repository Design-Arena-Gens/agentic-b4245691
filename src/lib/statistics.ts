import {
  addDays,
  differenceInCalendarWeeks,
  endOfWeek,
  format,
  isWithinInterval,
  parseISO,
  startOfWeek,
  subWeeks,
} from "date-fns";
import { Guest, GuestAppearance } from "@/types/guest";
import { SECTOR_COLORS } from "@/lib/constants";

interface GuestActivitySummary {
  guestId: string;
  total: number;
  thisWeek: number;
  thisMonth: number;
  thisYear: number;
  lastAppearance?: string;
}

interface SectorDistributionPoint {
  secteur: string;
  passages: number;
  couleur: string;
}

interface WeeklyTrendPoint {
  semaine: string;
  passages: number;
}

interface FormatBreakdownPoint {
  format: GuestAppearance["format"];
  passages: number;
}

const now = new Date();

const isWithinLastDays = (date: string, days: number) => {
  const parsed = parseISO(date);
  const start = addDays(now, -days);
  return parsed >= start && parsed <= now;
};

const isWithinCurrentYear = (date: string) => {
  const parsed = parseISO(date);
  return parsed.getFullYear() === now.getFullYear();
};

export const summarizeGuestActivity = (guest: Guest): GuestActivitySummary => {
  const sortedAppearances = [...guest.historique].sort(
    (a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime(),
  );

  const total = sortedAppearances.length;
  const thisWeek = sortedAppearances.filter((a) => isWithinLastDays(a.date, 7))
    .length;
  const thisMonth = sortedAppearances.filter((a) => isWithinLastDays(a.date, 30))
    .length;
  const thisYear = sortedAppearances.filter((a) => isWithinCurrentYear(a.date))
    .length;

  return {
    guestId: guest.id,
    total,
    thisWeek,
    thisMonth,
    thisYear,
    lastAppearance: sortedAppearances[0]?.date,
  };
};

export const summarizeAllGuests = (guests: Guest[]) =>
  guests.map(summarizeGuestActivity);

export const buildSectorDistribution = (
  guests: Guest[],
): SectorDistributionPoint[] => {
  const counts: Record<string, number> = {};

  guests.forEach((guest) => {
    guest.historique.forEach((appearance) => {
      appearance.secteurs.forEach((secteur) => {
        counts[secteur] = (counts[secteur] || 0) + 1;
      });
    });
  });

  return Object.entries(counts).map(([secteur, passages]) => ({
    secteur,
    passages,
    couleur: SECTOR_COLORS[secteur as keyof typeof SECTOR_COLORS] ?? "#6b7280",
  }));
};

export const buildWeeklyTrend = (guests: Guest[]): WeeklyTrendPoint[] => {
  const weeksToDisplay = 12;
  const start = subWeeks(now, weeksToDisplay - 1);
  const points: WeeklyTrendPoint[] = [];

  for (let i = 0; i < weeksToDisplay; i += 1) {
    const weekStart = startOfWeek(addDays(start, i * 7), { weekStartsOn: 1 });
    const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });

    const passages = guests.reduce((acc, guest) => {
      const weeklyCount = guest.historique.filter((appearance) =>
        isWithinInterval(parseISO(appearance.date), {
          start: weekStart,
          end: weekEnd,
        })
      ).length;
      return acc + weeklyCount;
    }, 0);

    points.push({
      semaine: `${format(weekStart, "dd MMM")} - ${format(weekEnd, "dd MMM")}`,
      passages,
    });
  }

  return points;
};

export const buildFormatBreakdown = (
  guests: Guest[],
): FormatBreakdownPoint[] => {
  const counts: Record<GuestAppearance["format"], number> = {
    Interview: 0,
    Débat: 0,
    Chronique: 0,
    Reportage: 0,
    "Table ronde": 0,
  };

  guests.forEach((guest) => {
    guest.historique.forEach((appearance) => {
      counts[appearance.format] += 1;
    });
  });

  return Object.entries(counts).map(([format, passages]) => ({
    format: format as GuestAppearance["format"],
    passages,
  }));
};

export const computeGuestRecencyScore = (guest: Guest) => {
  if (!guest.historique.length) {
    return 0;
  }

  const mostRecent = guest.historique
    .map((h) => parseISO(h.date))
    .sort((a, b) => b.getTime() - a.getTime())[0];

  const weeksSinceLast = differenceInCalendarWeeks(now, mostRecent);

  return Math.max(0, 10 - weeksSinceLast); // simple capped score
};
