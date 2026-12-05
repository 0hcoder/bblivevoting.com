export type ContestantStatus = 'nominated' | 'safe' | 'eliminated';

export interface Contestant {
  id: string;
  slug: string;
  name: string;
  initials: string;
  imageUrl: string;
  tagline: string;
  profession: string;
  hometown: string;
  status: ContestantStatus;
  eliminatedWeek?: number;
  initialVotes: number;
  bio: string;
  highlights: string[];
  instagramHandle?: string;
  instagramUrl?: string;
}

export interface WeeklyNomination {
  week: number;
  label: string;
  dateRange: string;
  status: 'active' | 'completed';
  nominatedSlugs: string[];
  evictedSlug?: string;
  savedNote?: string;
}

export const SEASON_INFO = Object.freeze({
  seasonNumber: 20,
  title: 'Bigg Boss 20',
  currentWeek: 13,
  votingWindowNote: 'Week 13 Fan Poll • Closes Sunday 10:00 PM IST',
});

export const CONTESTANTS: Contestant[] = [
  {
    id: 'tanmay-singh',
    slug: 'tanmay-singh',
    imageUrl: '/images/contestants/tanmay-singh.jpg',
    name: 'Tanmay Singh',
    initials: 'TS',
    tagline: 'Esports creator & strategist',
    profession: 'Creator & Gamer',
    hometown: 'Delhi',
    status: 'nominated',
    initialVotes: 48210,
    bio: 'Known as ScoutOP, Tanmay brings calm tactical thinking to task alliances and Weekend Ka Vaar debates.',
    highlights: [
      'Won Week 11 Captaincy Immunity Task',
      'Led Team Alpha to 3 consecutive luxury budget wins',
      'Zero personal fouls across 13 weeks',
    ],
    instagramHandle: 'scoutop',
    instagramUrl: 'https://www.instagram.com/scoutop/',
  },
  {
    id: 'arishfa-khan',
    slug: 'arishfa-khan',
    imageUrl: '/images/contestants/arishfa-khan.jpg',
    name: 'Arishfa Khan',
    initials: 'AK',
    tagline: 'Television actor & digital storyteller',
    profession: 'Actor & Influencer',
    hometown: 'Mumbai',
    status: 'nominated',
    initialVotes: 46950,
    bio: 'One of the youngest contenders in the house, Arishfa has built a vocal fanbase with fearless nominations and sharp task play.',
    highlights: [
      'Survived 4 consecutive nomination weeks',
      'Winner of the Week 9 Endurance Arena task',
      'Top trending housemate on social polls',
    ],
    instagramHandle: 'arishfakhan138',
    instagramUrl: 'https://www.instagram.com/arishfakhan138/',
  },
  {
    id: 'qazi-ahmad-tauqeer',
    slug: 'qazi-ahmad-tauqeer',
    imageUrl: '/images/contestants/qazi-ahmad-tauqeer.jpg',
    name: 'Qazi Ahmad Tauqeer',
    initials: 'QT',
    tagline: 'Singer, performer & wildcard voice',
    profession: 'Playback Singer',
    hometown: 'Srinagar',
    status: 'nominated',
    initialVotes: 41320,
    bio: 'A former reality winner returning to the spotlight, Qazi balances emotional depth with composed conflict resolution.',
    highlights: [
      'Saved by audience mandate in Week 8 & Week 12',
      'Composed the house anthem during Diwali special',
    ],
    instagramHandle: 'qazitouqeer_official',
    instagramUrl: 'https://www.instagram.com/qazitouqeer_official/',
  },
  {
    id: 'aamrapali-dubey',
    slug: 'aamrapali-dubey',
    imageUrl: '/images/contestants/aamrapali-dubey.jpg',
    name: 'Aamrapali Dubey',
    initials: 'AD',
    tagline: 'Regional cinema star & house anchor',
    profession: 'Film Actor',
    hometown: 'Gorakhpur',
    status: 'nominated',
    initialVotes: 38740,
    bio: 'Commanding respect across age groups, Aamrapali is known for witty one-liners and mediating kitchen politics.',
    highlights: [
      'Named Best Entertainer in Week 10',
      'Held captaincy for 2 consecutive weeks',
    ],
    instagramHandle: 'aamrapali1101',
    instagramUrl: 'https://www.instagram.com/aamrapali1101/',
  },
  {
    id: 'mahhi-vij',
    slug: 'mahhi-vij',
    imageUrl: '/images/contestants/mahhi-vij.jpg',
    name: 'Mahhi Vij',
    initials: 'MV',
    tagline: 'Veteran TV actor & outspoken realist',
    profession: 'Television Actor',
    hometown: 'New Delhi',
    status: 'nominated',
    initialVotes: 34180,
    bio: 'Never afraid to call out double standards, Mahhi has become a pivotal voice in every Weekend Ka Vaar episode.',
    highlights: [
      'Won Ticket to Mid-Season Finale immunity',
      'Most decisive nomination call in Week 13',
    ],
    instagramHandle: 'mahhivij',
    instagramUrl: 'https://www.instagram.com/mahhivij/',
  },
  {
    id: 'yung-dsa',
    slug: 'yung-dsa',
    imageUrl: '/images/contestants/yung-dsa.jpg',
    name: 'Yung DSA',
    initials: 'YD',
    tagline: 'Independent hip-hop artist',
    profession: 'Rapper & Producer',
    hometown: 'Chandigarh',
    status: 'nominated',
    initialVotes: 29450,
    bio: 'Brings raw energy and freestyle cyphers to the house, turning high-tension tasks into memorable moments.',
    highlights: [
      'Viral freestyle performance in Week 7',
      'Won 2 physical task medallions',
    ],
    instagramHandle: 'yung_dsa',
    instagramUrl: 'https://www.instagram.com/yung_dsa/',
  },
  {
    id: 'uditi-singh',
    slug: 'uditi-singh',
    imageUrl: '/images/contestants/uditi-singh.jpg',
    name: 'Uditi Singh',
    initials: 'US',
    tagline: 'Model, entrepreneur & quiet contender',
    profession: 'Model & Founder',
    hometown: 'Jaipur',
    status: 'nominated',
    initialVotes: 24890,
    bio: 'Strategic and observant, Uditi rarely raises her voice but consistently outlasts louder rivals in endurance tasks.',
    highlights: [
      'Finished top 2 in the 6-hour freeze challenge',
      'Saved in Week 11 double-eviction scare',
    ],
    instagramHandle: 'uditisinghh',
    instagramUrl: 'https://www.instagram.com/uditisinghh/',
  },
  {
    id: 'gullu-sharma',
    slug: 'gullu-sharma',
    imageUrl: '/images/contestants/gullu-sharma.svg',
    name: 'Gullu Sharma',
    initials: 'GS',
    tagline: 'Stand-up comic & crowd pleaser',
    profession: 'Comedian',
    hometown: 'Lucknow',
    status: 'safe',
    initialVotes: 0,
    bio: 'Current House Captain for Week 13, Gullu earned immunity after winning the Domino Vault task.',
    highlights: [
      'Week 13 House Captain (Immune)',
      'Zero nominations in Weeks 1–5',
    ],
  },
  {
    id: 'rohan-kapoor',
    slug: 'rohan-kapoor',
    imageUrl: '/images/contestants/rohan-kapoor.svg',
    name: 'Rohan Kapoor',
    initials: 'RK',
    tagline: 'Fitness coach & reality alum',
    profession: 'Athlete & Coach',
    hometown: 'Pune',
    status: 'safe',
    initialVotes: 0,
    bio: 'Secured safety in Week 13 via the secret confession room power card.',
    highlights: [
      'Undefeated in physical head-to-head tasks',
    ],
  },
  {
    id: 'meera-nair',
    slug: 'meera-nair',
    imageUrl: '/images/contestants/meera-nair.svg',
    name: 'Meera Nair',
    initials: 'MN',
    tagline: 'Lifestyle vlogger & dancer',
    profession: 'Content Creator',
    hometown: 'Kochi',
    status: 'eliminated',
    eliminatedWeek: 12,
    initialVotes: 0,
    bio: 'Evicted in Week 12 after a close four-way elimination vote.',
    highlights: [
      'Reached Top 10 in Bigg Boss 20',
    ],
  },
  {
    id: 'kabir-malhotra',
    slug: 'kabir-malhotra',
    imageUrl: '/images/contestants/kabir-malhotra.svg',
    name: 'Kabir Malhotra',
    initials: 'KM',
    tagline: 'Music video director & choreographer',
    profession: 'Choreographer',
    hometown: 'Mumbai',
    status: 'eliminated',
    eliminatedWeek: 11,
    initialVotes: 0,
    bio: 'Left the house in Week 11 following a surprise mid-week eviction.',
    highlights: [
      'Directed the Week 6 musical luxury task',
    ],
  },
  {
    id: 'sana-qureshi',
    slug: 'sana-qureshi',
    imageUrl: '/images/contestants/sana-qureshi.svg',
    name: 'Sana Qureshi',
    initials: 'SQ',
    tagline: 'Radio host & debate panelist',
    profession: 'RJ & Host',
    hometown: 'Hyderabad',
    status: 'eliminated',
    eliminatedWeek: 10,
    initialVotes: 0,
    bio: 'Eliminated in Week 10 after 70 days in the house.',
    highlights: [
      'Hosted the Bigg Boss Midnight Radio task',
    ],
  },
];

export const WEEKLY_NOMINATIONS: WeeklyNomination[] = [
  {
    week: 13,
    label: 'Week 13 (Live)',
    dateRange: 'Dec 1 – Dec 7, 2026',
    status: 'active',
    nominatedSlugs: [
      'tanmay-singh',
      'arishfa-khan',
      'qazi-ahmad-tauqeer',
      'aamrapali-dubey',
      'mahhi-vij',
      'yung-dsa',
      'uditi-singh',
    ],
    savedNote: 'Gullu Sharma (Captain) & Rohan Kapoor (Power Card) are safe.',
  },
  {
    week: 12,
    label: 'Week 12',
    dateRange: 'Nov 24 – Nov 30, 2026',
    status: 'completed',
    nominatedSlugs: ['meera-nair', 'qazi-ahmad-tauqeer', 'yung-dsa', 'uditi-singh'],
    evictedSlug: 'meera-nair',
    savedNote: 'Qazi Ahmad Tauqeer topped the Week 12 audience poll.',
  },
  {
    week: 11,
    label: 'Week 11',
    dateRange: 'Nov 17 – Nov 23, 2026',
    status: 'completed',
    nominatedSlugs: ['kabir-malhotra', 'uditi-singh', 'mahhi-vij', 'arishfa-khan'],
    evictedSlug: 'kabir-malhotra',
    savedNote: 'Tanmay Singh held immunity as Week 11 Captain.',
  },
  {
    week: 10,
    label: 'Week 10',
    dateRange: 'Nov 10 – Nov 16, 2026',
    status: 'completed',
    nominatedSlugs: ['sana-qureshi', 'aamrapali-dubey', 'yung-dsa'],
    evictedSlug: 'sana-qureshi',
    savedNote: 'Single eviction on Weekend Ka Vaar.',
  },
];

export function getContestantBySlug(slug: string): Contestant | undefined {
  return CONTESTANTS.find((c) => c.slug === slug);
}

export function getNominatedContestants(): Contestant[] {
  return CONTESTANTS.filter((c) => c.status === 'nominated');
}
