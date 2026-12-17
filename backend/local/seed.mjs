/**
 * Fictional personas and seed exchanges for local development only.
 * All identities, emails, cities, wishlists, and delivery notes are fictional.
 */
export const DEMO_PERSONAS = [
  { sub: 'user-alex', name: 'Alex Morgan', email: 'alex@example.com', city: 'Brooklyn, NY' },
  { sub: 'user-sophie', name: 'Sophie Chen', email: 'sophie@example.com', city: 'Portland, OR' },
  { sub: 'user-james', name: 'James Wilson', email: 'james@example.com', city: 'Austin, TX' },
  { sub: 'user-maya', name: 'Maya Patel', email: 'maya@example.com', city: 'Chicago, IL' },
  { sub: 'user-oliver', name: 'Oliver Reed', email: 'oliver@example.com', city: 'Seattle, WA' },
  { sub: 'user-emma', name: 'Emma Brooks', email: 'emma@example.com', city: 'Denver, CO' },
];

export const SEED_EXCHANGE_IDS = {
  winter: '11111111-1111-4111-8111-111111111111',
  friends: '22222222-2222-4222-8222-222222222222',
  past: '33333333-3333-4333-8333-333333333333',
};

function offsetDate(daysFromToday) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

const wish = (id, name, price, priority = 'Nice to have', url = '') => ({
  id,
  name,
  price,
  url,
  priority,
});

export function buildSeedExchanges() {
  const joinDeadline = offsetDate(7);
  const exchangeDate = offsetDate(14);
  const pastDate = '2025-12-25';
  const pastDeadline = '2025-12-10';

  const makeParticipant = (persona, wishes, giftStatus = 'Not started', delivery = '', assignmentVersion = 0) => ({
    id: persona.sub,
    name: persona.name,
    city: persona.city,
    joined: true,
    wishes,
    delivery,
    giftStatus,
    assignmentVersion,
  });

  const [alex, sophie, james, maya, oliver] = DEMO_PERSONAS;

  return [
    {
      id: SEED_EXCHANGE_IDS.winter,
      organiserId: alex.sub,
      name: 'The Winter Circle',
      description: 'A little something for the people who make the season brighter.',
      budget: 50,
      currency: 'USD',
      date: exchangeDate,
      deadline: joinDeadline,
      participants: [
        makeParticipant(alex, [
          wish('w1', 'A really good coffee table book', 28, 'Most wanted'),
          wish('w2', 'Ceramic matcha cup', 24, 'Nice to have'),
        ], 'Not started', 'Leave with building concierge (demo)'),
        makeParticipant(sophie, [
          wish('w3', 'A cozy wool scarf', 32, 'Most wanted'),
          wish('w4', 'Something for my plants', 20, 'Nice to have'),
        ], 'Not started', 'Side porch parcel box (demo)'),
        makeParticipant(james, [
          wish('w5', 'Specialty coffee beans', 18, 'Nice to have'),
        ], 'Not started', 'Unit 4B mailroom (demo)'),
        makeParticipant(maya, [], 'Not started', ''),
        makeParticipant(oliver, [
          wish('w6', 'A little desk plant', 25, 'Surprise me'),
        ], 'Not started', ''),
      ],
      restrictions: [[sophie.sub, james.sub]],
      assignments: null,
      status: 'OPEN',
      version: 1,
    },
    {
      id: SEED_EXCHANGE_IDS.friends,
      organiserId: sophie.sub,
      name: 'Friendsmas 2026',
      description: 'Our annual holiday exchange, wherever we are.',
      budget: 35,
      currency: 'USD',
      date: exchangeDate,
      deadline: joinDeadline,
      participants: [
        makeParticipant(alex, [
          wish('w11', 'Hand-poured soy candle', 22, 'Most wanted'),
          wish('w12', 'Linen pocket notebook', 15, 'Nice to have'),
        ], 'Not started', 'Leave on porch mat (demo)', 1),
        makeParticipant(sophie, [
          wish('w13', 'Artisan Earl Grey tea tin', 20, 'Most wanted'),
          wish('w14', 'Brass bookmark', 14, 'Surprise me'),
        ], 'Shopping', 'Front desk lobby (demo)', 1),
        makeParticipant(james, [
          wish('w15', 'Pour-over coffee carafe', 30, 'Most wanted'),
        ], 'Not started', 'Apt 12 parcel locker (demo)', 1),
        makeParticipant(maya, [
          wish('w16', 'Botanical illustration print', 26, 'Nice to have'),
        ], 'Not started', 'Back garden gate (demo)', 1),
        makeParticipant(oliver, [
          wish('w17', 'Mini terracotta planter set', 24, 'Nice to have'),
        ], 'Purchased', 'Reception desk (demo)', 1),
      ],
      restrictions: [],
      assignments: {
        [alex.sub]: sophie.sub,
        [sophie.sub]: james.sub,
        [james.sub]: maya.sub,
        [maya.sub]: oliver.sub,
        [oliver.sub]: alex.sub,
      },
      status: 'DRAWN',
      version: 1,
    },
    {
      id: SEED_EXCHANGE_IDS.past,
      organiserId: maya.sub,
      name: 'The 2025 Exchange',
      description: 'A little holiday magic from last year.',
      budget: 40,
      currency: 'USD',
      date: pastDate,
      deadline: pastDeadline,
      participants: [
        makeParticipant(alex, [], 'Sent', '', 1),
        makeParticipant(sophie, [], 'Sent', '', 1),
        makeParticipant(james, [], 'Sent', '', 1),
        makeParticipant(maya, [], 'Sent', '', 1),
      ],
      restrictions: [],
      assignments: {
        [alex.sub]: maya.sub,
        [maya.sub]: james.sub,
        [james.sub]: sophie.sub,
        [sophie.sub]: alex.sub,
      },
      status: 'COMPLETED',
      version: 1,
    },
  ];
}
