import React from 'react';

export default function GridBackground({ children, className = '' }) {
  return (
    <div className={`relative min-h-screen bg-[#07090e] text-zinc-100 overflow-x-hidden ${className}`}>
      {/* Background SVG Grid Pattern */}
      <div 
        className="fixed inset-0 pointer-events-none opacity-25 z-0"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px)
          `,
          backgroundSize: '36px 36px',
        }}
      />

      {/* Radial vignette mask */}
      <div 
        className="fixed inset-0 pointer-events-none z-0"
        style={{
          background: 'radial-gradient(circle 800px at 50% 10%, rgba(30, 58, 138, 0.12), transparent 70%), radial-gradient(circle 600px at 80% 80%, rgba(13, 148, 136, 0.06), transparent 70%)',
        }}
      />

      {/* Subtle scanline texture */}
      <div 
        className="fixed inset-0 pointer-events-none opacity-[0.02] z-0"
        style={{
          backgroundImage: 'repeating-linear-gradient(0deg, #000, #000 2px, transparent 2px, transparent 4px)',
        }}
      />

      <div className="relative z-10">{children}</div>
    </div>
  );
}
