interface CyberpunkBackdropProps {
  liteMode?: boolean;
  isLegacy?: boolean;
}

export function CyberpunkBackdrop({ isLegacy = false }: CyberpunkBackdropProps) {
  if (isLegacy) {
    return (
      <div
        aria-hidden="true"
        className="no-print fixed inset-0 pointer-events-none z-0 bg-[#F3F5F8]"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="no-print fixed inset-0 pointer-events-none z-0 bizu-futuristic-canvas"
    />
  );
}
