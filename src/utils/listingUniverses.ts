import type Feather from '@expo/vector-icons/Feather';
import type { ComponentProps } from 'react';

import type { ListingUniverse } from '@/api';
import { colors } from '@/theme';

type Icon = ComponentProps<typeof Feather>['name'];

/** Words, icon and colours of each universe shown with the shared list and detail screens. */
export const LISTING_UNIVERSES: Record<
  ListingUniverse,
  {
    title: string;
    subtitle: string;
    icon: Icon;
    search: string;
    empty: string;
    tint: string;
    ink: string;
    /** Prefilled WhatsApp message to LOCAPPCI about one listing. */
    ask: (name: string, url: string) => string;
    advice: { title: string; text: string };
  }
> = {
  immobilier: {
    title: 'Immobilier',
    subtitle: 'Maisons, appartements, terrains',
    icon: 'home',
    search: 'Villa, studio, terrain…',
    empty: 'Les biens à vendre ou à louer apparaîtront ici.',
    tint: colors.brand.navyTint,
    ink: colors.brand.navy,
    ask: (name, url) => `Bonjour LOCAPPCI, je suis intéressé(e) par le bien « ${name} ». Pouvez-vous me mettre en contact ?\n${url}`,
    advice: { title: 'Avant de vous engager', text: 'Visitez le bien et vérifiez les documents (titre, bail) avant tout paiement.' },
  },
  emploi: {
    title: 'Emploi',
    subtitle: 'Offres d’emploi et stages',
    icon: 'briefcase',
    search: 'Commercial, comptable, stage…',
    empty: 'Les offres d’emploi apparaîtront ici.',
    tint: colors.brand.orangeTint,
    ink: colors.brand.orangeText,
    ask: (name, url) => `Bonjour LOCAPPCI, je souhaite postuler à l’offre « ${name} ». Comment envoyer ma candidature ?\n${url}`,
    advice: { title: 'Attention aux arnaques', text: 'Un recruteur ne vous demande jamais d’argent pour un emploi.' },
  },
  annonces: {
    title: 'Annonces',
    subtitle: 'Événements et annonces',
    icon: 'calendar',
    search: 'Concert, salon, formation…',
    empty: 'Les événements et annonces apparaîtront ici.',
    tint: colors.brand.greenTint,
    ink: colors.brand.greenText,
    ask: (name, url) => `Bonjour LOCAPPCI, je voudrais des informations sur « ${name} ».\n${url}`,
    advice: { title: 'Bon à savoir', text: 'Vérifiez la date et le lieu auprès de l’organisateur avant de vous déplacer.' },
  },
};

export const isListingUniverse = (u: unknown): u is ListingUniverse =>
  u === 'immobilier' || u === 'emploi' || u === 'annonces';
