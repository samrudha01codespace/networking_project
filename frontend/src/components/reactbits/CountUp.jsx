import React, { useEffect, useState, useRef } from 'react';

export default function CountUp({
  to,
  from = 0,
  duration = 1.2,
  className = '',
  suffix = '',
  prefix = '',
}) {
  const [count, setCount] = useState(from);
  const startTimeRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    let startTimestamp = null;
    const step = (timestamp) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const progress = Math.min((timestamp - startTimestamp) / (duration * 1000), 1);
      // easeOutExpo
      const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const current = Math.round(from + (to - from) * ease);
      setCount(current);

      if (progress < 1) {
        requestRef.current = requestAnimationFrame(step);
      }
    };

    requestRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(requestRef.current);
  }, [to, from, duration]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}{count}{suffix}
    </span>
  );
}
