// The terms residents agree to before they use WSTED. DRAFT: a lawyer reads these before a public launch.
// Every line must be true of the app. Change the version when the terms change in a way that matters: each phone is
// then asked to agree again.
export const TERMS_VERSION = '2026-12-24';

export const TERMS: { title: string; text: string }[] = [
  { title: 'What WSTED is', text: 'WSTED is a community prototype run by the WaterBoys (“we”). It isn’t a City of New York service and it isn’t for emergencies. It’s free. We may change it, pause it or end it.' },
  { title: 'Using it', text: 'Log only real pet waste, in public places. Keep people, license plates and the inside of homes out of your photos. Don’t send false reports. Stay safe: don’t step into traffic or onto private property to log something. WSTED isn’t meant for children under 13.' },
  { title: 'What we save', text: 'When you log waste, we save your photo, the exact place and the time. We take location details out of the photo file itself. We don’t ask for your name or email. Your phone gets a random number that keeps your logs together. We also save when you agreed to these terms and any feedback you send. To stop spam, we keep a scrambled form of your internet address for an hour or so.' },
  { title: 'Who sees it', text: 'Anyone can see the place and time on the map. Only our team can see your photo, your feedback and the name we make from your phone’s random number. The companies that host the app, its database and its map (Vercel, Supabase and OpenFreeMap) handle data to run it, including your internet address.' },
  { title: 'How long we keep it', text: 'We delete photos about a day after you send them. We keep places and times, without the photo, to learn where waste builds up.' },
  { title: 'Your photos', text: 'Your photos stay yours. You let us use them only to check a log. We’d ask you before using one for anything else.' },
  { title: 'No promises', text: 'We can’t promise that a spot gets cleaned, or that the map is complete or right. You use WSTED as it is, at your own risk, as far as the law allows.' },
  { title: 'Changes and questions', text: 'If these terms change in a way that matters, we’ll ask you to agree again. To ask a question, or to have something of yours removed, use Feedback in the app.' },
];
