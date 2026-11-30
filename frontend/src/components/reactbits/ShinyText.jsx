import React from 'react';

export default function ShinyText({
  text,
  disabled = false,
  speed = 4,
  className = '',
}) {
  const animationDuration = `${speed}s`;

  return (
    <span
      className={`inline-block text-transparent bg-clip-text ${
        disabled
          ? 'text-zinc-400'
          : 'bg-gradient-to-r from-zinc-300 via-white to-zinc-300 bg-[length:200%_auto] animate-shimmer'
      } ${className}`}
      style={{
        animationDuration,
        backgroundImage: disabled
          ? 'none'
          : 'linear-gradient(120deg, rgba(255, 255, 255, 0.4) 0%, rgba(255, 255, 255, 1) 50%, rgba(255, 255, 255, 0.4) 100%)',
      }}
    >
      {text}
    </span>
  );
}
