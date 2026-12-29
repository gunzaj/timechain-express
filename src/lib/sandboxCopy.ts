export const SANDBOX_COPY = {
  title: 'Send a test parcel',
  sizeGroup: 'Test parcel size',
  sizes: {
    simple: { name: 'Simple payment', detail: '1 input · 140 vB' },
    typical: { name: 'Typical payment', detail: '2 inputs · 220 vB' },
    many: { name: 'Many small coins', detail: '8 inputs · 620 vB' },
  },
  feeLine: '{sats} ({fiat}) for {size} vB',
  feeLineNoFiat: '{sats} for {size} vB',
  boardsNext: 'Boards the next truck (~10 mins)',
  boardsTruck: 'Boards projected truck #{slot}',
  boardsBehind: 'Sits behind the next {count} projected trucks',
  roadBadge: 'Your test parcel',
  roadTruckLabel: 'Next +{offset}',
  roadQueueLabel: 'Projected trucks ahead',
  roadBehind: 'Your test parcel waits behind these trucks',
} as const;
