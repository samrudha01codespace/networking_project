import React, { useEffect, useState, useRef } from 'react';

const CHARS = 'ABCDEF0123456789!@#$%^&*()_+-=~';

export default function DecryptedText({
  text,
  speed = 40,
  maxIterations = 10,
  animateOn = 'mount', // 'mount' | 'hover'
  className = '',
  parentClassName = '',
}) {
  const [displayText, setDisplayText] = useState(text);
  const [isHovered, setIsHovered] = useState(false);
  const intervalRef = useRef(null);

  const startDecryption = () => {
    let iteration = 0;
    clearInterval(intervalRef.current);

    intervalRef.current = setInterval(() => {
      setDisplayText(() =>
        text
          .split('')
          .map((char, index) => {
            if (char === ' ') return ' ';
            if (index < iteration / (maxIterations / text.length)) {
              return text[index];
            }
            return CHARS[Math.floor(Math.random() * CHARS.length)];
          })
          .join('')
      );

      if (iteration >= maxIterations) {
        clearInterval(intervalRef.current);
        setDisplayText(text);
      }
      iteration += 1;
    }, speed);
  };

  useEffect(() => {
    if (animateOn === 'mount') {
      startDecryption();
    } else {
      setDisplayText(text);
    }
    return () => clearInterval(intervalRef.current);
  }, [text]);

  const handleMouseEnter = () => {
    if (animateOn === 'hover') {
      setIsHovered(true);
      startDecryption();
    }
  };

  return (
    <span
      className={`inline-block font-mono ${parentClassName}`}
      onMouseEnter={handleMouseEnter}
    >
      <span className={className}>{displayText}</span>
    </span>
  );
}
