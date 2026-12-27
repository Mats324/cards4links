import { expect, it } from "vitest";
import { MetadataParser } from "../src/metadata-parser";

const PAGE = "http://aaa.com:8080/blog/post";

it.each([
  ["img/a.png", "http://aaa.com:8080/blog/img/a.png"],
  ["../a.png", "http://aaa.com:8080/a.png"],
  ["/a.png", "http://aaa.com:8080/a.png"],
  [" https://cdn.com/a b.png ", "https://cdn.com/a%20b.png"],
  ["data:image/png;base64,AAAA", "data:image/png;base64,AAAA"],
])("resolves the image and icon %j against the page", async (path, expected) => {
  const html = `<title>T</title><meta property="og:image" content="${path}"><link rel="icon" href="${path}">`;
  const metadata = await new MetadataParser(PAGE, html).parse();
  expect(metadata).toMatchObject({ image: expected, favicon: expected });
});

it("drops an image address that is not valid", async () => {
  const html = '<title>T</title><meta property="og:image" content="http://">';
  expect((await new MetadataParser(PAGE, html).parse())?.image).toBeUndefined();
});

it.each([
  ['<link rel="shortcut icon" href="/s.ico">', "s.ico"],
  ['<link rel="apple-touch-icon" href="/t.png"><link rel="ICON" href="/i.png">', "i.png"],
  ['<link rel="apple-touch-icon-precomposed" href="/t.png">', "t.png"],
  ['<link rel="mask-icon" href="/m.svg">', undefined],
])("finds the icon in %s", async (links, file) => {
  const metadata = await new MetadataParser(PAGE, `<title>T</title>${links}`).parse();
  expect(metadata?.favicon).toBe(file && `http://aaa.com:8080/${file}`);
});

it("uses the Twitter image when there is no Open Graph one", async () => {
  const html = '<title>T</title><meta name="twitter:image" content="/t.png">';
  expect((await new MetadataParser(PAGE, html).parse())?.image).toBe("http://aaa.com:8080/t.png");
});
