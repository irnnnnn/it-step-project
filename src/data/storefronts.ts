import type { SupermarketId } from '@/src/types/supermarket';

interface Storefront {
  url: string;
  search: (productName: string) => string;
}

export const STOREFRONTS: Record<SupermarketId, Storefront> = {
  atb: {
    url: 'https://www.atbmarket.com/',
    search: (name) => `https://www.atbmarket.com/sch?lang=uk&location=1154&query=${encodeURIComponent(name)}`,
  },
  silpo: {
    url: 'https://silpo.ua/',
    search: (name) => `https://silpo.ua/search?find=${encodeURIComponent(name)}`,
  },
  varus: {
    url: 'https://varus.ua/odesa',
    search: (name) => `https://varus.ua/odesa/search?q=${encodeURIComponent(name)}`,
  },
  fozzy: {
    url: 'https://fozzyshop.ua/',
    search: (name) => `https://fozzyshop.ua/search/${encodeURIComponent(name)}`,
  },
  tavria: {
    url: 'https://www.tavriav.ua/',
    search: (name) => `https://www.tavriav.ua/search?name=${encodeURIComponent(name)}`,
  },
  kopiyka: {
    url: 'https://kopiyka.ua/',
    search: (name) => `https://kopiyka.ua/search?data=${encodeURIComponent(name)}`,
  },
  metro: {
    url: 'https://metro.zakaz.ua/uk/stores/odesa/',
    search: (name) => `https://metro.zakaz.ua/uk/search/?q=${encodeURIComponent(name)}`,
  },
};
