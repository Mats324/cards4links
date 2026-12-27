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
