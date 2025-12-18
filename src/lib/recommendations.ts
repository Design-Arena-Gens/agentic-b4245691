import { differenceInCalendarDays, parseISO } from "date-fns";
import { FORMATS } from "@/lib/constants";
import { Guest, GuestAppearance, Sector } from "@/types/guest";

interface RecommendationInput {
  sujet: string;
  secteur?: Sector;
  format?: GuestAppearance["format"];
  tonalite?: "Analytique" | "Terrain" | "Prospective" | "Contrepoint";
}

interface GuestRecommendation {
  guest: Guest;
  score: number;
  raisons: string[];
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

const keywordMatchScore = (guest: Guest, keywords: string[]) => {
  if (keywords.length === 0) return 0;
  const haystack = normalize(
    [
      guest.bio,
      guest.notes,
      guest.secteurs.join(" "),
      guest.historique
        .map((h) => [h.emission, h.sujet, h.notes].join(" "))
        .join(" "),
    ].join(" "),
  );

  const score = keywords.reduce((acc, kw) => {
    if (haystack.includes(normalize(kw))) {
      return acc + 2;
    }
    return acc;
  }, 0);

  return score;
};

const scoreRecency = (appearance: GuestAppearance | undefined) => {
  if (!appearance) return 0;
  const diff = differenceInCalendarDays(new Date(), parseISO(appearance.date));
  if (diff <= 7) return 4;
  if (diff <= 30) return 3;
  if (diff <= 90) return 2;
  return 1;
};

export const recommendGuests = (
  guests: Guest[],
  input: RecommendationInput,
): GuestRecommendation[] => {
  const keywords = input.sujet
    .split(/[,\s]+/)
    .map((kw) => kw.trim())
    .filter(Boolean);

  return guests
    .map((guest) => {
      const raisons: string[] = [];
      let score = 0;

      if (input.secteur) {
        if (guest.secteurs.includes(input.secteur)) {
          score += 4;
          raisons.push(`Expert·e confirmé·e en ${input.secteur}`);
        } else {
          score -= 2;
        }
      }

      if (input.format) {
        const hasFormat = guest.historique.some(
          (a) => a.format === input.format,
        );
        if (hasFormat) {
          score += 2;
          raisons.push(`Habitué·e au format ${input.format.toLowerCase()}`);
        }
      }

      const keywordScore = keywordMatchScore(guest, keywords);
      if (keywordScore > 0) {
        score += keywordScore;
        raisons.push("Correspondance avec les mots-clés du sujet");
      }

      const mostRecent = guest.historique
        .slice()
        .sort(
          (a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime(),
        )[0];
      const recencyScore = scoreRecency(mostRecent);
      score += recencyScore;
      if (recencyScore >= 3) {
        raisons.push("Intervention récente en antenne");
      }

      return { guest, score, raisons };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
};

export const buildExternalSearchSuggestions = (
  input: RecommendationInput,
) => {
  const baseKeywords = new Set<string>();
  baseKeywords.add(input.sujet);
  if (input.secteur) {
    baseKeywords.add(`${input.secteur.toLowerCase()} expert`);
    baseKeywords.add(`${input.secteur.toLowerCase()} radio`);
  }
  if (input.format) {
    baseKeywords.add(`${input.format.toLowerCase()} invité`);
  }

  const tonaliteMap: Record<
    NonNullable<RecommendationInput["tonalite"]>,
    string[]
  > = {
    Analytique: ["think tank", "chercheur", "professeur"],
    Terrain: ["reporter", "terrain", "ONG"],
    Prospective: ["futuriste", "innovation", "prospective"],
    Contrepoint: ["tribune", "chroniqueur critique", "opinion"],
  };

  if (input.tonalite) {
    tonaliteMap[input.tonalite].forEach((kw) => baseKeywords.add(kw));
  }

  return Array.from(baseKeywords)
    .map((keyword) => keyword.trim())
    .filter(Boolean);
};

export const getFormatsForSelect = () =>
  FORMATS.map((format) => ({
    label: format,
    value: format,
  }));
