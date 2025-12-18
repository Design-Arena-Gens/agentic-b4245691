import { FiltersState, Guest } from "@/types/guest";

const normalize = (value: unknown) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

const buildGuestSearchCorpus = (guest: Guest) => {
  const baseFields = [
    guest.nom,
    guest.prenom,
    guest.statut,
    guest.organisation,
    guest.fonction,
    guest.bio,
    guest.notes,
    guest.secteurs.join(" "),
    guest.tags?.join(" "),
  ];

  const historyFields = guest.historique
    .map((h) => [h.emission, h.sujet, h.format, h.notes, h.secteurs.join(" ")])
    .flat();

  const linkFields = guest.liens.map((l) => [l.label, l.url]).flat();

  return normalize([...baseFields, ...historyFields, ...linkFields].join(" "));
};

export const applyGuestFilters = (
  guests: Guest[],
  filters: FiltersState,
): Guest[] => {
  const normalizedSearch = normalize(filters.recherche);

  return guests
    .map((guest) => {
      const historiqueFiltre = guest.historique.filter((appearance) => {
        if (
          filters.formats.length > 0 &&
          !filters.formats.includes(appearance.format)
        ) {
          return false;
        }

        if (filters.dateDebut && appearance.date < filters.dateDebut) {
          return false;
        }

        if (filters.dateFin && appearance.date > filters.dateFin) {
          return false;
        }

        if (
          filters.secteurs.length > 0 &&
          !appearance.secteurs.some((secteur) =>
            filters.secteurs.includes(secteur),
          )
        ) {
          return false;
        }

        return true;
      });

      return {
        ...guest,
        historique: historiqueFiltre,
      };
    })
    .filter((guest) => {
      if (filters.secteurs.length > 0) {
        const hasMatchingSector = guest.secteurs.some((sector) =>
          filters.secteurs.includes(sector),
        );

        if (!hasMatchingSector) {
          return false;
        }
      }

      if (filters.statuts.length > 0) {
        const normalizedStatus = normalize(guest.statut);
        const matchesStatus = filters.statuts.some(
          (status) => normalize(status) === normalizedStatus,
        );
        if (!matchesStatus) {
          return false;
        }
      }

      if (filters.minPassages !== undefined) {
        if (guest.historique.length < filters.minPassages) {
          return false;
        }
      }

      if (filters.maxPassages !== undefined) {
        if (guest.historique.length > filters.maxPassages) {
          return false;
        }
      }

      if (filters.recherche.trim().length > 0) {
        const corpus = buildGuestSearchCorpus(guest);
        if (!corpus.includes(normalizedSearch)) {
          return false;
        }
      }

      return true;
    });
};
