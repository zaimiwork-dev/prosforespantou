// Eight pages of Discount Markt's leaflets 27–31/12 ('new') and 17–24/12 ('old')
// of 2026, as lib/pdf-page gives them, with only the shapes and pictures
// lib/dm-leaflet-page looks at.
import data from './dm-leaflet-pages.json';

type Box = [number, number, number, number];
type Run = [text: string, x0: number, y0: number, x1: number, y1: number, font: number];
type Shape = [x0: number, y0: number, x1: number, y1: number, segments: number];

export const page = (of: 'new' | 'old', no: number) => {
  const p = data.pages.find((x) => x.of === of && x.no === no)!;
  return {
    no,
    width: p.size[0],
    height: p.size[1],
    runs: (p.runs as Run[]).map(([text, x0, y0, x1, y1, font]) => ({ text, box: [x0, y0, x1, y1] as Box, color: '0,0,0', font: data.fonts[font] })),
    shapes: (p.shapes as Shape[]).map(([x0, y0, x1, y1, segments]) => ({ box: [x0, y0, x1, y1] as Box, color: null, segments })),
    images: (p.images as Box[]).map((box) => ({ box })),
  };
};
