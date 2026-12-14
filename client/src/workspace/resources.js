const channels = [
  [
    /programming|software|DSA|algorithms?|javascript|python|coding|data structure/i,
    "freeCodeCamp.org",
    "@freecodecamp",
  ],
  [/design|portfolio|figma|prototype/i, "Figma", "@Figma"],
  [
    /math|calculus|algebra|statistics|data|probability/i,
    "Khan Academy",
    "@khanacademy",
  ],
  [
    /physics|circuits|chip|mechanics|engineering|power|electronics|civil|logic/i,
    "NPTEL",
    "@nptelhrd",
  ],
  [/./, "MIT OpenCourseWare", "@mitocw"],
];
const channel = (topic) =>
  channels.find((c) => c[0].test(topic)) || channels.at(-1);
export const channelFor = (topic) => channel(topic)[1];
export const channelLink = (topic) =>
  "https://www.youtube.com/" +
  channel(topic)[2] +
  "/search?query=" +
  encodeURIComponent(topic);
