// Three more sharks for the tooth beds, in the same loft as the five that were there (src/album/tooth.js says what each number does).
//   dusky        like a bull shark's, but slimmer and leaning: straight in front, hollow behind, finely sawn
//   mako         a smooth dagger, no saw at all, thick through the middle, on a deep and narrow root
//   great white  a broad flat triangle with a coarse saw a finger can count, and no dark band between it and the root
import { addTooth } from '../album/tooth.js';

addTooth('dusky', {
  L: [[0, -0.41, 0.01], [0.14, -0.49, 0.11], [0.3, -0.45, 0.25], [0.55, -0.235, 0.5], [0.8, 0.0, 0.78], [1, 0.17, 1.0]],
  R: [[0, 0.41, 0.02], [0.14, 0.5, 0.12], [0.3, 0.46, 0.25], [0.45, 0.335, 0.34], [0.62, 0.262, 0.52], [0.82, 0.232, 0.77], [1, 0.17, 1.0]],
  vr: 0.3, bow: 0.1, archP: 1.6, chev: 0.07, bourl: 0.02, tc: [0.058, 0.02], kc: [0.13, 0.05], pc: [0.85, 0.7],
  tr: [0.08, 0.032], boss: 0.45, saw: 0.0085, rows: 60, lite: 28, curl: (c) => 0.03 * c * c,
}, 0x33414f, 0.21);

addTooth('mako', {
  L: [[0, -0.27, 0.0], [0.13, -0.34, 0.1], [0.27, -0.27, 0.27], [0.36, -0.178, 0.36], [0.55, -0.135, 0.56], [0.78, -0.058, 0.81], [1, 0.045, 1.0]],
  R: [[0, 0.28, 0.02], [0.13, 0.35, 0.11], [0.27, 0.29, 0.27], [0.36, 0.2, 0.35], [0.55, 0.168, 0.55], [0.78, 0.122, 0.8], [1, 0.045, 1.0]],
  vr: 0.29, bow: 0.17, archP: 1.3, chev: 0.06, bourl: 0.018, tc: [0.075, 0.024], kc: [0.3, 0.1], pc: [0.75, 0.8],
  tr: [0.1, 0.036], boss: 0.7, saw: 0, rows: 26, lite: 14, curl: (c) => 0.09 * c * (1 - 0.7 * c),
}, 0x2b3440, 0.36);

addTooth('great_white', {
  L: [[0, -0.36, 0.02], [0.13, -0.445, 0.11], [0.29, -0.43, 0.25], [0.55, -0.285, 0.51], [0.8, -0.125, 0.78], [1, 0.015, 1.0]],
  R: [[0, 0.37, 0.03], [0.13, 0.455, 0.12], [0.29, 0.44, 0.25], [0.55, 0.305, 0.5], [0.8, 0.15, 0.77], [1, 0.015, 1.0]],
  vr: 0.28, bow: 0.085, archP: 1.7, chev: 0.045, bourl: 0, tc: [0.056, 0.03], kc: [0.1, 0.06], pc: [0.7, 0.7],
  tr: [0.078, 0.036], boss: 0.25, saw: 0.0155, rows: 46, lite: 26, curl: (c) => 0.02 * c * c,
}, 0x6a5a45, 0.44);

// How long one of them is in the sea (units). A real tooth is a hand's breadth at the most and nobody would ever see it, so all of
// them are drawn larger, the small ones more than the big ones, but always in their right order
export const seaSize = (inch) => 0.36 + 0.24 * inch;
