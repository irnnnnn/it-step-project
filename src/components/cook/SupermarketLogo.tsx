import type { SupermarketId } from '@/src/types/supermarket';

interface SupermarketLogoProps {
  id: SupermarketId;
}

export function SupermarketLogo({ id }: SupermarketLogoProps) {
  switch (id) {
    case 'atb':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#FFFFFF" stroke="#E3EAE4" strokeWidth="1.5" />
          <text
            x="60"
            y="34"
            textAnchor="middle"
            fill="#C32328"
            fontSize="26"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            letterSpacing="1"
          >
            АТБ
          </text>
          <path d="M2 41h116v13a8 8 0 0 1-8 8H10a8 8 0 0 1-8-8V41z" fill="#256BB1" />
          <text
            x="60"
            y="55"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="11"
            fontWeight="700"
            fontFamily="Arial, sans-serif"
            letterSpacing="2"
          >
            МАРКЕТ
          </text>
        </svg>
      );

    case 'silpo':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="10" fill="#FF8522" />
          <circle cx="24" cy="32" r="5" fill="#FFFFFF" opacity="0.9" />
          <text
            x="70"
            y="39"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="800"
            fontFamily="Manrope, Arial, sans-serif"
          >
            Сільпо
          </text>
        </svg>
      );

    case 'varus':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#FFFFFF" stroke="#E3EAE4" strokeWidth="1.5" />
          <path
            d="M15 20l9 24 9-24"
            stroke="#6CB33E"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="18" r="3.5" fill="#F58220" />
          <text
            x="73"
            y="39"
            textAnchor="middle"
            fill="#F58220"
            fontSize="19"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            letterSpacing="0.5"
          >
            VARUS
          </text>
        </svg>
      );

    case 'fozzy':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#004B93" />
          <rect x="2" y="42" width="116" height="20" rx="0" fill="#C81D25" />
          <rect x="2" y="42" width="116" height="20" rx="8" fill="#C81D25" />
          <rect x="2" y="40" width="116" height="6" fill="#C81D25" />
          <text
            x="60"
            y="33"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="23"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            letterSpacing="1.2"
          >
            FOZZY
          </text>
          <text
            x="60"
            y="55"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="Arial, sans-serif"
            letterSpacing="1.5"
          >
            CASH &amp; CARRY
          </text>
        </svg>
      );

    case 'tavria':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#FFFFFF" stroke="#E3EAE4" strokeWidth="1.5" />
          <text
            x="48"
            y="38"
            textAnchor="middle"
            fill="#003B73"
            fontSize="16"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            letterSpacing="0.3"
          >
            ТАВРІЯ
          </text>
          <rect x="87" y="17" width="22" height="30" rx="5" fill="#D71920" />
          <text
            x="98"
            y="38"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="18"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
          >
            В
          </text>
        </svg>
      );

    case 'kopiyka':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#2C9F45" />
          <circle cx="23" cy="32" r="10" fill="#FFE042" />
          <path d="M19 33c1.5 2.5 6.5 2.5 8 0" stroke="#2C9F45" strokeWidth="2" fill="none" strokeLinecap="round" />
          <circle cx="20.5" cy="29.5" r="1.2" fill="#2C9F45" />
          <circle cx="25.5" cy="29.5" r="1.2" fill="#2C9F45" />
          <text
            x="73"
            y="37"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="15.5"
            fontWeight="800"
            fontFamily="Manrope, Arial, sans-serif"
          >
            Копійка
          </text>
        </svg>
      );

    case 'metro':
      return (
        <svg viewBox="0 0 120 64" className="h-12 w-24" aria-hidden="true">
          <rect x="2" y="2" width="116" height="60" rx="8" fill="#002D72" />
          <text
            x="60"
            y="41"
            textAnchor="middle"
            fill="#FFE500"
            fontSize="24"
            fontWeight="900"
            fontFamily="Arial, sans-serif"
            letterSpacing="1.5"
          >
            METRO
          </text>
        </svg>
      );
  }
}
