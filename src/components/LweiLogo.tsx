import React from 'react';

interface LweiLogoProps {
  compact?: boolean;
  tone?: 'dark' | 'light';
}

export const LweiLogo: React.FC<LweiLogoProps> = ({ compact = false, tone = 'dark' }) => {
  const ink = tone === 'dark' ? '#1C2430' : '#FAF7F0';
  const subInk = tone === 'dark' ? '#2A3342' : '#D9CCB0';

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2.5 select-none">
        <svg
          width="36"
          height="24"
          viewBox="0 0 110 64"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <path d="M8 10H18V50H38V56H8V10Z" fill={ink} />
          <path
            d="M36 54C50 48 56 32 45 14C59 24 61 44 45 55C42 57 38 56 36 54Z"
            fill={ink}
          />
          <path
            d="M52 54C66 48 72 32 61 14C75 24 77 44 61 55C58 57 54 56 52 54Z"
            fill={ink}
          />
          <path
            d="M68 54C82 48 88 32 77 14C91 24 93 44 77 55C74 57 70 56 68 54Z"
            fill={ink}
          />
        </svg>
        <div className="leading-none">
          <span
            className="block text-base font-bold tracking-tight"
            style={{ fontFamily: 'var(--font-serif)', color: ink }}
          >
            LWEI INVEST
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center select-none">
      <div className="flex items-end gap-0.5 leading-none">
        <span
          className="text-[46px] sm:text-[52px] font-semibold tracking-tight leading-none"
          style={{ fontFamily: 'var(--font-serif)', color: ink }}
        >
          L
        </span>
        {/* Triple crescent wave mark forming the stylized W */}
        <svg
          width="66"
          height="46"
          viewBox="0 0 88 60"
          fill="none"
          aria-hidden="true"
          className="-mx-1 mb-0.5"
        >
          <path
            d="M4 51C22 45 27 25 14 7C32 18 35 42 15 54C11 56 7 54 4 51Z"
            fill={ink}
          />
          <path
            d="M26 51C44 45 49 25 36 7C54 18 57 42 37 54C33 56 29 54 26 51Z"
            fill={ink}
          />
          <path
            d="M48 51C66 45 71 25 58 7C76 18 79 42 59 54C55 56 51 54 48 51Z"
            fill={ink}
          />
        </svg>
        <span
          className="text-[46px] sm:text-[52px] font-semibold tracking-tight leading-none"
          style={{ fontFamily: 'var(--font-serif)', color: ink }}
        >
          EI
        </span>
      </div>
      <div className="w-full flex justify-end pr-0.5 -mt-1">
        <span
          className="text-sm sm:text-base font-semibold tracking-[0.06em]"
          style={{ fontFamily: 'var(--font-serif)', color: subInk }}
        >
          SDVM, S.A.
        </span>
      </div>
    </div>
  );
};
