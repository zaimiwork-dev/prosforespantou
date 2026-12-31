// Four pages of Γαλαξίας' leaflet 14-31/12/2026 as lib/pdf-page gives them, with only the shapes
// lib/galaxias-leaflet looks at: 2 (fresh food, yellow and mint cards), 11 (names in a maker's own
// letters), 26 (drinks), 37 (one maker's page: the picture stands left of its price). `marks`: of
// pdf.pictureFiles.
import data from './galaxias-leaflet-pages.json';

type Box = [number, number, number, number];
type Page = {
  no: number; width: number; height: number; marks: string[]; images: { box: Box }[];
  runs: { text: string; box: Box; color: string; font: string; z: number }[]; shapes: { box: Box; color: string; segments: number }[];
};
export const pages = data as unknown as Page[];
export const page = (no: number) => pages.find((p) => p.no === no)!;
