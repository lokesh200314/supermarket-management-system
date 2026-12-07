import React from 'react';

interface AppLogoProps {
  size?: number;
  variant?: 'default' | 'light';
  className?: string;
}

/**
 * Fresh Mart Supermarket emblem: rounded squircle mark with a crisp
 * shopping basket silhouette and fresh leaf accent.
 */
export const AppLogo: React.FC<AppLogoProps> = ({
  size = 32,
  variant = 'default',
  className = '',
}) => {
  const isLight = variant === 'light';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="freshMartBg"
          x1="4"
          y1="2"
          x2="36"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#4E6EF2" />
          <stop offset="55%" stopColor="#6384FF" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient
          id="freshMartLeaf"
          x1="20"
          y1="6"
          x2="31"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>

      {/* Emblem container */}
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="11"
        fill={isLight ? 'rgba(255,255,255,0.18)' : 'url(#freshMartBg)'}
      />

      {/* Fresh leaf accent above basket */}
      <path
        d="M21.5 14.5C21.5 10.2 25.1 7.5 29.8 7.5C29.8 11.8 26.8 14.8 22.3 14.8"
        fill="url(#freshMartLeaf)"
      />

      {/* Minimalist shopping basket */}
      <path
        d="M11 16.5H29L27.1 27.2C26.8 28.8 25.4 30 23.8 30H16.2C14.6 30 13.2 28.8 12.9 27.2L11 16.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M15.2 16.5L18.4 10.8"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Basket ribs */}
      <path
        d="M16.5 20.5V26M20 20.5V26M23.5 20.5V26"
        stroke={isLight ? '#4E6EF2' : '#4E6EF2'}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
};
