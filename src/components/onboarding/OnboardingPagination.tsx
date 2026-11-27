interface OnboardingPaginationProps {
  total: number;
  current: number;
  onSelect?: (index: number) => void;
}

export default function OnboardingPagination({
  total,
  current,
  onSelect,
}: OnboardingPaginationProps) {
  return (
    <div className="flex items-center justify-center gap-2" role="tablist" aria-label="Onboarding steps">
      {Array.from({ length: total }).map((_, index) => {
        const isActive = index === current;
        return (
          <button
            key={index}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={`Step ${index + 1}`}
            onClick={() => onSelect?.(index)}
            className={`h-2 rounded-full transition-all duration-300 ${
              isActive
                ? 'w-6 bg-[#FFF559] shadow-[0_0_10px_rgba(255,245,89,0.6)]'
                : 'w-2 bg-white/25 hover:bg-white/40'
            }`}
          />
        );
      })}
    </div>
  );
}
