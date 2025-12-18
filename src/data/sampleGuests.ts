import { addDays } from "date-fns";
import { Guest, Sector } from "@/types/guest";

const today = new Date();

const makeAppearanceDate = (offsetInDays: number) =>
  addDays(today, offsetInDays).toISOString();

const secteurs: Sector[] = [
  "Politique",
  "Géopolitique",
  "Économie",
  "Société",
  "Culture",
  "Sport",
  "Technologie",
  "Environnement",
];

export const ALL_SECTORS = secteurs;

export const SAMPLE_GUESTS: Guest[] = [
  {
    id: "guest-001",
    nom: "Martin",
    prenom: "Claire",
    statut: "Chroniqueuse indépendante",
    secteurs: ["Politique", "Société"],
    organisation: "Radio Hexagone",
    fonction: "Analyste politique",
    bio: "Spécialiste des transitions démocratiques, elle couvre les élections européennes et locales depuis 10 ans.",
    liens: [
      {
        id: "l1",
        label: "LinkedIn",
        url: "https://www.linkedin.com/in/clairemartin",
      },
      {
        id: "l2",
        label: "Site personnel",
        url: "https://clairemartin.fr",
      },
    ],
    notes:
      "Disponible les matins; évite les plateaux télé le vendredi. Préfère les interviews à deux voix.",
    historique: [
      {
        id: "a1",
        date: makeAppearanceDate(-3),
        emission: "Matinale politique",
        sujet: "Réforme des institutions locales",
        format: "Interview",
        secteurs: ["Politique"],
      },
      {
        id: "a2",
        date: makeAppearanceDate(-12),
        emission: "Décryptage du soir",
        sujet: "Les jeunes et la participation citoyenne",
        format: "Débat",
        secteurs: ["Société"],
      },
      {
        id: "a3",
        date: makeAppearanceDate(-38),
        emission: "Table ronde municipale",
        sujet: "Budget participatif: bilan 2024",
        format: "Table ronde",
        secteurs: ["Politique", "Société"],
      },
    ],
  },
  {
    id: "guest-002",
    nom: "Nguyen",
    prenom: "Thierry",
    statut: "Économiste",
    secteurs: ["Économie", "Technologie"],
    organisation: "Institut du Numérique Responsable",
    fonction: "Directeur recherche & prospective",
    bio: "Auteur de plusieurs rapports sur l'impact économique de l'intelligence artificielle et la souveraineté numérique.",
    liens: [
      {
        id: "l3",
        label: "LinkedIn",
        url: "https://www.linkedin.com/in/thierrynguyen",
      },
    ],
    notes:
      "Apprécie les émissions en studio. Peut fournir des projections chiffrées. Très réactif par email.",
    historique: [
      {
        id: "a4",
        date: makeAppearanceDate(-1),
        emission: "Point Tech & Éco",
        sujet: "Impacts économiques de la régulation de l'IA",
        format: "Chronique",
        secteurs: ["Économie", "Technologie"],
      },
      {
        id: "a5",
        date: makeAppearanceDate(-15),
        emission: "Les Experts du Midi",
        sujet: "Startups deeptech et souveraineté",
        format: "Débat",
        secteurs: ["Économie"],
      },
      {
        id: "a6",
        date: makeAppearanceDate(-80),
        emission: "Regards croisés",
        sujet: "Relocalisation industrielle et innovation",
        format: "Table ronde",
        secteurs: ["Économie"],
      },
    ],
  },
  {
    id: "guest-003",
    nom: "Ben Amar",
    prenom: "Sofia",
    statut: "Reporter terrain",
    secteurs: ["Géopolitique", "Société"],
    organisation: "Indépendante",
    fonction: "Reporter indépendante Moyen-Orient",
    bio: "Correspondante basée à Amman, spécialiste des dynamiques sociales en zone de conflit.",
    liens: [
      {
        id: "l4",
        label: "Portfolio",
        url: "https://sofiabenamar.world",
      },
    ],
    notes:
      "Disponible en visio. Prévenir 48h à l'avance pour les passages matinaux.",
    historique: [
      {
        id: "a7",
        date: makeAppearanceDate(-6),
        emission: "Regards sur le monde",
        sujet: "Voix de la jeunesse irakienne",
        format: "Reportage",
        secteurs: ["Géopolitique", "Société"],
      },
      {
        id: "a8",
        date: makeAppearanceDate(-20),
        emission: "Brèves du monde",
        sujet: "Mobilisation citoyenne au Liban",
        format: "Interview",
        secteurs: ["Géopolitique"],
      },
      {
        id: "a9",
        date: makeAppearanceDate(-120),
        emission: "Grand Angle",
        sujet: "Les femmes médiatrices en Syrie",
        format: "Reportage",
        secteurs: ["Société"],
      },
    ],
  },
  {
    id: "guest-004",
    nom: "Dumas",
    prenom: "Julien",
    statut: "Consultant sport & culture",
    secteurs: ["Sport", "Culture"],
    organisation: "Cabinet Foot&Scene",
    fonction: "Fondateur",
    bio: "Accompagne les clubs professionnels et festivals dans leur stratégie de marque et d'engagement des publics.",
    liens: [
      {
        id: "l5",
        label: "LinkedIn",
        url: "https://www.linkedin.com/in/juliendumas",
      },
      {
        id: "l6",
        label: "Podcast",
        url: "https://podcast.com/vision-sportive",
      },
    ],
    notes:
      "Propose souvent des angles croisant culture et sport. Disponible en studio après 10h.",
    historique: [
      {
        id: "a10",
        date: makeAppearanceDate(-9),
        emission: "Terrain de jeu",
        sujet: "Sport féminin et droits télé",
        format: "Débat",
        secteurs: ["Sport"],
      },
      {
        id: "a11",
        date: makeAppearanceDate(-32),
        emission: "Culture Club",
        sujet: "Festivals urbains et culture locale",
        format: "Interview",
        secteurs: ["Culture"],
      },
      {
        id: "a12",
        date: makeAppearanceDate(-65),
        emission: "Territoires en mouvement",
        sujet: "Clubs sportifs et attractivité des villes moyennes",
        format: "Table ronde",
        secteurs: ["Sport", "Société"],
      },
    ],
  },
];
