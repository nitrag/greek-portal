export type GeoInput = { id: string; street: string; city: string; state: string; zip: string };
export type GeoPoint = { lat: number; lng: number };

export interface Geocoder {
  /** Every input id is present in the result; null means no match. */
  geocodeBatch(rows: GeoInput[]): Promise<Map<string, GeoPoint | null>>;
}
