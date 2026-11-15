/**
 * Countries that actually trade on the short-sea network we serve. The API
 * stores the country as a plain name, so this list is only a picker aid — a
 * legacy value that is not here is still shown and kept.
 */
export const COUNTRY_NAMES = [
  'Austria',
  'Belgium',
  'Bulgaria',
  'Croatia',
  'Cyprus',
  'Czechia',
  'Denmark',
  'Estonia',
  'Finland',
  'France',
  'Germany',
  'Greece',
  'Hungary',
  'Ireland',
  'Italy',
  'Latvia',
  'Lithuania',
  'Luxembourg',
  'Malta',
  'Morocco',
  'Netherlands',
  'Norway',
  'Poland',
  'Portugal',
  'Romania',
  'Slovakia',
  'Slovenia',
  'Spain',
  'Sweden',
  'Turkey',
  'United Kingdom',
] as const

export type CountryName = (typeof COUNTRY_NAMES)[number]
