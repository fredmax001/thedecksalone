import { ChevronLeft, User, Headphones, Calendar, Check } from 'lucide-react';
import { motion } from 'framer-motion';

export type OnboardingAccountType = 'USER' | 'DJ' | 'EVENT_ORGANIZER';

interface AccountTypeSelectorProps {
  selectedRole: OnboardingAccountType | null;
  onSelectRole: (role: OnboardingAccountType) => void;
  onContinue: () => void;
  onBack: () => void;
  eventOrganizerEnabled?: boolean;
}

export default function AccountTypeSelector({
  selectedRole,
  onSelectRole,
  onContinue,
  onBack,
  eventOrganizerEnabled = true,
}: AccountTypeSelectorProps) {
  const allOptions: {
    id: OnboardingAccountType;
    title: string;
    description: string;
    icon: React.ElementType;
  }[] = [
    {
      id: 'USER',
      title: 'Listener / Fan',
      description: 'Listen, follow DJs, discover mixes and events',
      icon: User,
    },
    {
      id: 'DJ',
      title: 'DJ / Creator',
      description: 'Upload mixes, grow your fanbase and get booked',
      icon: Headphones,
    },
    {
      id: 'EVENT_ORGANIZER',
      title: 'Event Organiser',
      description: 'Create events, manage tickets and promote events',
      icon: Calendar,
    },
  ];

  const options = eventOrganizerEnabled
    ? allOptions
    : allOptions.filter((o) => o.id !== 'EVENT_ORGANIZER');

  return (
    <motion.div
      className="flex flex-col justify-between flex-1 w-full max-w-md mx-auto px-6 pt-[max(14px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      {/* Top Bar */}
      <div>
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <img
            src="/logo-web.webp"
            alt="Deck Salone"
            className="h-7 w-auto object-contain select-none"
          />

          <div className="w-8" />
        </div>

        {/* Title & Subtitle */}
        <div className="mt-6 text-center">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Join Deck Salone
          </h1>
          <p className="mt-2.5 text-sm text-[#B3B3B3] max-w-[270px] mx-auto leading-relaxed">
            Choose your starting role — you can add another anytime.
          </p>
        </div>

        {/* Clean 3 Selectable Role Cards */}
        <div className="mt-8 space-y-4">
          {options.map((option) => {
            const isSelected = selectedRole === option.id;
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSelectRole(option.id)}
                aria-pressed={isSelected}
                className={`w-full text-left rounded-2xl p-5 transition-all duration-200 border relative overflow-hidden ${
                  isSelected
                    ? 'border-[#FFF559] bg-gradient-to-br from-[#FFF559]/[0.12] via-[#161509] to-[#0D0D0D] shadow-[0_0_28px_rgba(255,245,89,0.14)]'
                    : 'border-white/15 bg-[#111111]/90 hover:border-white/30'
                }`}
              >
                <div className="flex items-center gap-4">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'text-[#FFF559] bg-[#FFF559]/15'
                        : 'text-white/85 bg-white/5'
                    }`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={2} />
                  </div>

                  <div className="flex-1 min-w-0 pr-4">
                    <h2 className="font-display text-base sm:text-lg font-bold text-white">
                      {option.title}
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-[#B3B3B3] leading-relaxed">
                      {option.description}
                    </p>
                  </div>

                  {/* Yellow Checkmark Circle */}
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${
                      isSelected
                        ? 'bg-[#FFF559] text-black scale-100 opacity-100 shadow-[0_0_10px_rgba(255,245,89,0.5)]'
                        : 'border border-white/20 bg-transparent scale-90 opacity-0'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Continue Button */}
      <div className="pt-6">
        <button
          type="button"
          disabled={!selectedRole}
          onClick={onContinue}
          className={`w-full h-[52px] rounded-full font-bold text-sm sm:text-base transition-all duration-200 ${
            selectedRole
              ? 'bg-[#FFF559] text-black hover:brightness-105 active:scale-[0.98] shadow-[0_6px_24px_rgba(255,245,89,0.25)] cursor-pointer'
              : 'bg-[#FFF559]/30 text-black/50 cursor-not-allowed'
          }`}
        >
          Continue
        </button>
      </div>
    </motion.div>
  );
}
