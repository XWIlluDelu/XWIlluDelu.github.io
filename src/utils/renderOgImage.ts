import { fontData, experimental_getFontFileURL } from "astro:assets";
import satori, { type Font } from "satori";
import sharp from "sharp";
import { getFontPathByWeight } from "./getFontPathByWeight";

const families = [
  ["Google Sans Code", "--font-google-sans-code"],
  ["Noto Sans SC", "--font-og-noto-sans-sc"],
] as const;
const weights = [400, 700] as const;

async function loadFonts(url: URL): Promise<Font[]> {
  return Promise.all(
    families.flatMap(([name, variable]) =>
      weights.map(async weight => {
        const path = getFontPathByWeight(fontData[variable], weight);
        if (!path) throw new Error(`Missing OG font: ${name} ${weight}`);

        const response = await fetch(experimental_getFontFileURL(path, url));
        if (!response.ok) {
          throw new Error(
            `Failed to load ${name} ${weight}: ${response.status}`
          );
        }
        return { name, weight, data: await response.arrayBuffer() };
      })
    )
  );
}

// Reuse the font buffers so Satori can cache parsed fonts across cards.
let fonts: Promise<Font[]> | undefined;

export async function renderOgImage(
  url: URL,
  children: Parameters<typeof satori>[0]
) {
  fonts ??= loadFonts(url);
  const svg = await satori(
    {
      key: null,
      type: "div",
      props: {
        style: {
          background: "#fefbfb",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: families.map(([name]) => name).join(", "),
        },
        children: [
          {
            type: "div",
            props: {
              style: {
                position: "absolute",
                top: "-1px",
                right: "-1px",
                boxSizing: "border-box",
                border: "4px solid #000",
                background: "#ecebeb",
                opacity: "0.9",
                borderRadius: "4px",
                display: "flex",
                justifyContent: "center",
                margin: "2.5rem",
                width: "88%",
                height: "80%",
              },
            },
          },
          {
            type: "div",
            props: {
              style: {
                position: "relative",
                boxSizing: "border-box",
                border: "4px solid #000",
                background: "#fefbfb",
                borderRadius: "4px",
                display: "flex",
                justifyContent: "center",
                margin: "2rem",
                width: "88%",
                height: "80%",
              },
              children: {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    margin: "20px",
                    width: "90%",
                    height: "90%",
                  },
                  children,
                },
              },
            },
          },
        ],
      },
    },
    {
      width: 1200,
      height: 630,
      embedFont: true,
      fonts: await fonts,
    }
  );

  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();

  return new Response(new Uint8Array(pngBuffer), {
    headers: { "Content-Type": "image/png" },
  });
}
