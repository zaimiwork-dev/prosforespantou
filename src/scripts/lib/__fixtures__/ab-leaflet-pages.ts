// Six pages of ΑΒ's leaflet 14/12–02/01/2027, as lib/pdf-page gives them, with only
// the shapes lib/ab-leaflet looks at. Page numbers are those of the leaflet.
import data from './ab-leaflet-pages.json';

type Box = [number, number, number, number];
type Run = [text: string, x0: number, y0: number, x1: number, y1: number, color: number, font: number];
type Shape = [x0: number, y0: number, x1: number, y1: number, color: number, segments: number];

export const pages = data.pages.map((p) => ({
  no: p.no,
  width: p.size[0],
  height: p.size[1],
  runs: (p.runs as Run[]).map(([text, x0, y0, x1, y1, color, font]) => ({ text, box: [x0, y0, x1, y1] as Box, color: data.colors[color], font: data.fonts[font] })),
  shapes: (p.shapes as Shape[]).map(([x0, y0, x1, y1, color, segments]) => ({ box: [x0, y0, x1, y1] as Box, color: data.colors[color], segments })),
  images: (p.images as Box[]).map((box) => ({ box })),
}));

export const page = (no: number) => pages.find((p) => p.no === no)!;
