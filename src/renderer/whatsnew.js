// The big new things, shown once after an update. Add a version here only when it has something people should learn.
// Small fixes get no entry, and then nothing pops up. Each item: tab (and sec inside Settings) to open, at: what to light up.
window.WHATS_NEW = [
  { version: '1.0.30', items: [
    { title: 'Free minutes', text: 'Got a code from the friend who sent you Kindprep? Type it here. Then you need no keys.', tab: 'settings', sec: 'keys', at: ['#freeBox .setrow'] },
  ] },
  { version: '1.0.27', items: [
    { title: 'Your own backgrounds', text: 'Copy a picture from Pinterest, then click Paste next to a page.', tab: 'settings', sec: 'photos', at: ['#photosCard .setblock'] },
  ] },
  { version: '1.0.24', items: [
    { title: 'Updates now pop up', text: 'When a new version is ready, a box in the corner tells you. You can also check here.', tab: 'settings', sec: 'help', at: ['#updateCheck'] },
    { title: 'Get your old work back', text: 'New computer, or something is missing? Kindprep looks for a saved copy and brings it back.', tab: 'settings', sec: 'help', at: ['#oldWorkSet'] },
  ] },
];
