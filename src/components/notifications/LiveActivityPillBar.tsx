import { Link } from 'react-router-dom';
import {
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  X,
  Upload,
  Download,
  Calendar,
  Disc3,
  Briefcase,
} from 'lucide-react';
import { useLiveActivityStore, type LiveActivityKind } from '@/stores/liveActivityStore';

const KIND_ICONS: Record<LiveActivityKind, typeof Upload> = {
  'mix-upload': Upload,
  'audio-processing': Disc3,
  'file-download': Download,
  'event-publishing': Calendar,
  'booking-processing': Briefcase,
};

export function LiveActivityPillBar() {
  const activities = useLiveActivityStore((s) => s.activities);
  const dismissActivity = useLiveActivityStore((s) => s.dismissActivity);

  if (activities.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed right-3 sm:right-5 bottom-[calc(var(--bottom-nav-height,0px)+var(--mini-player-height,0px)+env(safe-area-inset-bottom,0px)+0.85rem)] z-[142] flex flex-col gap-2 w-[min(360px,calc(100vw-1.5rem))] pointer-events-none"
    >
      {activities.map((item) => {
        const KindIcon = KIND_ICONS[item.kind] || Disc3;
        return (
          <div
            key={item.id}
            className={`pointer-events-auto rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md transition-all ${
              item.status === 'failed'
                ? 'border-red-500/40 bg-[#181010]/95'
                : item.status === 'completed'
                ? 'border-emerald-500/40 bg-[#101813]/95'
                : 'border-[#FFF559]/40 bg-[#121212]/95'
            }`}
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    item.status === 'failed'
                      ? 'bg-red-500/15 text-red-400'
                      : item.status === 'completed'
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-[#FFF559]/15 text-[#FFF559]'
                  }`}
                >
                  {item.status === 'active' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : item.status === 'completed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <KindIcon className="w-3 h-3 text-neutral-400 flex-shrink-0" />
                    <p className="text-xs font-bold text-white truncate">{item.title}</p>
                    {item.progress !== null && item.status === 'active' && (
                      <span className="text-[0.6875rem] font-extrabold text-[#FFF559] flex-shrink-0">
                        {item.progress}%
                      </span>
                    )}
                  </div>
                  {item.detail && (
                    <p className="text-[0.6875rem] text-neutral-300 truncate mt-0.5">{item.detail}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-shrink-0">
                {item.status === 'failed' && item.onRetry && (
                  <button
                    type="button"
                    onClick={item.onRetry}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FFF559] text-black text-[0.6875rem] font-bold hover:brightness-105"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
                {item.status === 'completed' && item.actionUrl && (
                  <Link
                    to={item.actionUrl}
                    onClick={() => dismissActivity(item.id)}
                    className="px-2 py-1 rounded-lg bg-[#FFF559] text-black text-[0.6875rem] font-bold hover:brightness-105"
                  >
                    View
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => dismissActivity(item.id)}
                  aria-label="Dismiss activity pill"
                  className="p-1 text-neutral-400 hover:text-white rounded-lg"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {item.progress !== null && item.status === 'active' && (
              <div className="mt-2 w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#FFF559] transition-all duration-200"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
