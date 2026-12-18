import assert from "node:assert/strict";
import { parseOrder, placeSongs } from "../src/types/worshipPlan.ts";
import { calvarySunday } from "../src/frontend/components/show/calvarySunday.ts";

const expected = [
  "Joy To The World (Antioch)",
  "Hark The Herald Angels Sing (Mendelssohn)",
  "O Come All You Unfaithful",
  "King of Kings / O Come Let Us Adore Him",
].map((title, i) => ({ title, key: "DFDD"[i] }));
const rows = expected.map(
  ({ title, key }) => "0:00\t10:45 AM\t" + title + "\nKey: " + key,
);
const order = [
  "Service Item",
  "Before service",
  ...rows,
  "After service",
  "Total Time / End",
].join("\n");
assert.deepEqual(parseOrder(order), expected);
assert.deepEqual(
  parseOrder(rows.join("\n").replaceAll("\nKey:", " Key:")),
  expected,
);
assert.deepEqual(parseOrder("Prayer\nOffering"), []);
assert.deepEqual(parseOrder("First\nSecond Key: Ab", true), [
  { title: "First", key: "" },
  { title: "Second", key: "Ab" },
]);
const original = calvarySunday("").shows;
const refs = expected.map(({ title }, i) => ({
  name: title,
  type: i === 1 ? "show_placeholder" : "show",
  id: String(i),
}));
const result = placeSongs(original, expected, refs);
assert.deepEqual(
  result.filter((x) => x.data?.wtTitle).map((x) => x.name),
  expected.map((s) => s.title),
);
assert.equal(result.length, original.length);
assert.equal(
  result.find((x) => x.name === "Pastoral prayer"),
  original.find((x) => x.name === "Pastoral prayer"),
);
assert.equal(result.find((x) => x.id === "1").notes, "Key: F");
assert.deepEqual(placeSongs(result, expected, refs), result);
const replaced = placeSongs(
  result,
  expected,
  refs.map((x) => ({ ...x, type: "show" })),
);
assert.equal(replaced.find((x) => x.id === "1").type, "show");
const reprise = placeSongs(
  [],
  expected.concat(expected[0]),
  refs.concat(refs[0]),
);
assert.equal(reprise.length, 5);
assert.deepEqual(
  placeSongs(reprise, expected.concat(expected[0]), refs.concat(refs[0])),
  reprise,
);
console.log(
  "Planning order, keys, medley, Sunday slots, lyric replacement, repeat and reprise passed.",
);

import { chartLyrics } from "../src/types/planLyrics.ts";
const chart = chartLyrics(
  "{title: Test / Medley}\n{ccli: 1234}\n{c: Verse 1}\n[D]First [A/C#]line\n{soc}\n[G]Sing [Em7]again\n{eoc}\n{chorus}",
);
assert.equal(chart.title, "Test / Medley");
assert.equal(chart.meta.CCLI, "1234");
assert.equal(
  chart.text,
  "[Verse 1]\nFirst line\n\n[Chorus]\nSing again\n\n[Chorus]\nSing again",
);
assert.equal(
  chartLyrics("[Verse 1]\nPlain words").text,
  "[Verse 1]\nPlain words",
);
assert.throws(() => chartLyrics("{title: Empty}\n[D] [G]"));
console.log("ChordPro tests passed");

import { songPage } from "../src/types/planLyrics.ts";
const page =
  "Back Joy To The World (Antioch)\nCharts\n+ Add to Service\nEdit\nArtist\nGeorge Frideric Handel, Isaac Watts\nCopyright\nWords: Public Domain\nCCLI #\n24016\nDefault Key\nD\nLyrics\nChordPro®\nAttachments\nUses\nVerse 1\nJoy to the world the Lord is come\nLet earth receive her King\nVerse 2\nJoy to the earth the Savior reigns\nPlanning by WorshipTools";
const found = songPage(page, expected[0].title);
assert.equal(found.meta.CCLI, "24016");
assert.equal(found.meta.copyright, "Words: Public Domain");
assert.equal(
  found.text,
  "[Verse 1]\nJoy to the world the Lord is come\nLet earth receive her King\n\n[Verse 2]\nJoy to the earth the Savior reigns",
);
assert.equal(songPage(page, "Joy To The World"), null);
assert.equal(
  chartLyrics("### Verse 1\n\nFirst line").text,
  "[Verse 1]\nFirst line",
);
console.log("Song library lyrics and metadata passed");

import { planningLink } from "../src/types/worshipPlan.ts";
const list = "https://planning.worshiptools.com/app/account/test/service";
assert.equal(planningLink(list + "/sunday?tab=songs#x"), list + "/sunday");
assert.equal(planningLink(list + "/"), list);
assert.equal(planningLink(list.replace("planning.", "other.")), "");
assert.equal(planningLink("https://planning.worshiptools.com/account"), "");
assert.equal(planningLink("invalid"), "");

import { paginateSong } from "../src/types/planLyrics.ts";
const audit = "Last edited by Ashley 3 days ago";
assert.equal(
  songPage(
    page.replace("Planning by WorshipTools", audit + "\nMore UI"),
    expected[0].title,
  ).text,
  found.text,
);
let count = 0;
const newId = () => "page" + ++count;
function verse(n) {
  const values = Array.from({ length: n }, (_, i) => "Line " + (i + 1));
  return {
    group: "Verse",
    settings: { backgroundImage: "keep.jpg" },
    notes: "Test",
    items: [
      {
        lines: [...values, audit].map((value) => ({
          text: [{ value, style: "font-size:100px;" }],
        })),
      },
    ],
  };
}
for (const n of [4, 5, 6, 7, 8, 10, 12]) {
  const song = {
    slides: { a: verse(n) },
    layouts: {
      default: { slides: [{ id: "a", background: "test" }, { id: "a" }] },
    },
  };
  const result = paginateSong(song, newId, () => true);
  assert.equal(result.removed, 1);
  const slides = [
    song.slides.a,
    ...(song.slides.a.children || []).map((id) => song.slides[id]),
  ];
  assert.ok(
    slides.every(
      (s) =>
        s.items[0].lines.length <= 4 &&
        s.items[0].lines.length >= 2 &&
        s.settings.backgroundImage === "keep.jpg",
    ),
  );
  assert.deepEqual(
    slides.flatMap((s) => s.items[0].lines.map((l) => l.text[0].value)),
    Array.from({ length: n }, (_, i) => "Line " + (i + 1)),
  );
  assert.equal(paginateSong(song, newId, () => true).changed, false);
}
console.log(
  "Footer, grouping, line order, backgrounds and repeated repair passed",
);
