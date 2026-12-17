/**
 * npm run share-images
 *
 * Draws the favicon and the link-preview card (scripts/share-images/*.tsx)
 * and writes them to src/app as icon.png, opengraph-image.png and
 * opengraph-image.alt.txt, which Next.js serves as plain files.
 *
 * They used to be `icon.tsx` and `opengraph-image.tsx` in src/app. Those
 * render at build time anyway, but any route that imports `next/og` makes the
 * deployed Worker carry its renderer: a 1.4 MB WebAssembly module, a layout
 * engine and a font, about 740 KiB of the 3 MiB the free Workers plan allows.
 * Drawing them here keeps the same pictures and leaves all of that out.
 *
 * Run it again and commit the results whenever the festival's name, venue or
 * dates change in src/config/site.ts.
 */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import Icon from "./share-images/icon";
import OpengraphImage, { alt } from "./share-images/opengraph-image";

/** npm runs scripts from the repository root. */
const out = join(process.cwd(), "src", "app");

async function save(name: string, response: Response) {
  await writeFile(join(out, name), Buffer.from(await response.arrayBuffer()));
  console.log(`wrote src/app/${name}`);
}

async function main() {
  await save("icon.png", Icon());
  await save("opengraph-image.png", OpengraphImage());
  await writeFile(join(out, "opengraph-image.alt.txt"), alt);
  console.log("wrote src/app/opengraph-image.alt.txt");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
