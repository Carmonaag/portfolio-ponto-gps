export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="12" fill="url(#pontocerto-grad)" />
      <path
        d="M20 8C14.7533 8 10.5 12.2533 10.5 17.5C10.5 23.625 18.175 30.8 19.375 31.89C19.73 32.21 20.27 32.21 20.625 31.89C21.825 30.8 29.5 23.625 29.5 17.5C29.5 12.2533 25.2467 8 20 8Z"
        fill="white"
        fillOpacity="0.96"
      />
      <circle cx="20" cy="17.5" r="4.5" fill="#0F766E" />
      <path
        d="M20 15V17.6L21.8 18.8"
        stroke="white"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient
          id="pontocerto-grad"
          x1="0"
          y1="0"
          x2="40"
          y2="40"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#0D9488" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
    </svg>
  );
}

