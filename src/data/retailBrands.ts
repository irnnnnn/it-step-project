// Brand identities belong to retail offers, never to users' pantry entries.
export const RETAIL_BRANDS = {
  rozumnyi_vybir: 'Розумний вибір',
  svoia_liniia: 'Своя лінія',
  metro_chef: 'Metro Chef',
  mriia: 'Мрія',
  molokiia: 'Молокія',
  buronka: 'Бурьонка',
  ferma: 'Ферма',
  kvochka: 'Квочка',
  como: 'Комо',
  super_fileo: 'Супер Філео',
  premialle: 'Premialle',
  laciata: 'Łaciata',
  halychyna: 'Галичина',
  attuale: 'Attuale',
  aro: 'Aro',
  huercasa: 'Huercasa',
  torchyn: 'Торчин',
  fine_life: 'Fine Life',
  president: 'President',
  nasha_riaba: 'Наша Ряба',
  globyno: 'Глобино',
} as const;

export type RetailBrandId = keyof typeof RETAIL_BRANDS;

export function isRetailBrandId(id: unknown): id is RetailBrandId {
  return typeof id === 'string' && Object.hasOwn(RETAIL_BRANDS, id);
}
