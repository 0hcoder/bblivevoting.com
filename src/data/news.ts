export interface NewsItem {
  id: string;
  slug: string;
  title: string;
  category: 'Nominations' | 'Weekend Ka Vaar' | 'Tasks' | 'Voting';
  publishedAt: string;
  summary: string;
  body: string;
}

export const NEWS_ITEMS: NewsItem[] = [
  {
    id: 'week-13-nominations-lock',
    slug: 'week-13-nominations-lock',
    title: 'Week 13 Nominations: Seven Housemates Face Elimination',
    category: 'Nominations',
    publishedAt: '2026-12-02T14:30:00+05:30',
    summary:
      'Following the Domino Vault captaincy task, seven contestants entered the Week 13 danger zone while Gullu Sharma secured immunity.',
    body: 'Week 13 raised the stakes inside the Bigg Boss 20 house. After Gullu Sharma claimed the captaincy armband and Rohan Kapoor played his confession-room power card, seven housemates — Tanmay Singh, Arishfa Khan, Qazi Ahmad Tauqeer, Aamrapali Dubey, Mahhi Vij, Yung DSA, and Uditi Singh — were nominated for eviction. Official voting is open on JioHotstar until Sunday.',
  },
  {
    id: 'meera-nair-week-12-eviction',
    slug: 'meera-nair-week-12-eviction',
    title: 'Week 12 Eviction Recap: Meera Nair Exits the House',
    category: 'Weekend Ka Vaar',
    publishedAt: '2026-12-01T22:15:00+05:30',
    summary:
      'In one of the closest Sunday eliminations of Season 20, Meera Nair bowed out after 84 days.',
    body: 'Weekend Ka Vaar delivered a tense four-way elimination reveal. Qazi Ahmad Tauqeer was declared safe first, followed by Yung DSA and Uditi Singh, bringing Meera Nair’s 12-week journey to an emotional close.',
  },
  {
    id: 'jiohotstar-official-voting-timings',
    slug: 'jiohotstar-official-voting-timings',
    title: 'Official JioHotstar Voting Window & Daily Limits Explained',
    category: 'Voting',
    publishedAt: '2026-12-01T11:00:00+05:30',
    summary:
      'A reminder that fan polls reflect community sentiment only — official votes must be cast inside the JioHotstar app.',
    body: 'To make your vote count toward Weekend Ka Vaar evictions, open the JioHotstar app, sign in with your mobile number, navigate to Bigg Boss 20, and submit your vote before the weekly deadline. BB Live Voting tracks real-time fan sentiment independently.',
  },
  {
    id: 'domino-vault-task-highlights',
    slug: 'domino-vault-task-highlights',
    title: 'Domino Vault Task Splits House Alliances Ahead of Finale',
    category: 'Tasks',
    publishedAt: '2026-11-30T19:45:00+05:30',
    summary:
      'A high-stakes endurance and strategy challenge reshuffled alliances heading into the final month.',
    body: 'With the finale approaching, housemates were forced to choose between protecting their closest allies or claiming personal safety tokens. The resulting fallout directly shaped this week’s seven-person nomination list.',
  },
];
