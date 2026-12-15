// Picks the neighbourhood-level name for the address line from what OpenStreetMap (Nominatim) returns.
//
// In the Philippines OpenStreetMap returns several overlapping levels at once (district, "Barangay 383",
// village, quarter...), so the old order (suburb first) often showed the district instead of the barangay.
// There, a barangay wins: first any name that says "Barangay/Brgy", then the smallest area name.
const BARANGAY = /^(barangay|brgy\.?|bgy\.?)\s/i;

export function pickPlace(a) {
  if (!a) return undefined;
  if (a.country_code === 'ph') {
    const levels = [a.neighbourhood, a.quarter, a.suburb, a.village, a.hamlet].filter(Boolean);
    return levels.find((v) => BARANGAY.test(v)) || a.village || a.quarter || a.neighbourhood || a.suburb;
  }
  return a.suburb || a.neighbourhood || a.quarter || a.village;
}
