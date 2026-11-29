import React from 'react';
import { Link } from 'react-router-dom';
import { Play, Pause, Search, Lock } from 'lucide-react';
import { cn, getAvatarImageUrl, imageFallback } from '@/lib/utils';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { formatCompactNumber } from '@/lib/formatting';
import { getMixUrl } from '@/lib/slug';

/* ─── Primary Button (#FFF559 fill, Black bold text) ─── */
export function PrimaryButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full bg-gold text-black font-bold text-sm px-6 py-3.5 hover:brightness-105 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none',
        className
      )}
    >
      {children}
    </button>
  );
}

/* ─── Secondary Button (#111111 / #1B1B1B surface with subtle border) ─── */
export function SecondaryButton({
  children,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full bg-[#111111] hover:bg-[#1B1B1B] border border-white/15 text-white font-semibold text-sm px-6 py-3.5 active:scale-[0.98] transition-all disabled:opacity-50 disabled:pointer-events-none',
        className
      )}
    >
      {children}
    </button>
  );
}

/* ─── Search Bar (#1B1B1B surface, rounded-2xl) ─── */
export function SearchBar({
  value,
  onChange,
  onClick,
  placeholder = 'Search for music, DJs, sets, events...',
  readOnly = false,
  className,
}: {
  value?: string;
  onChange?: (val: string) => void;
  onClick?: () => void;
  placeholder?: string;
  readOnly?: boolean;
  className?: string;
}) {
  if (onClick && readOnly) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'w-full flex items-center gap-3 rounded-2xl bg-[#1B1B1B] border border-white/10 px-4 h-12 text-left text-text-muted hover:border-gold/40 transition-colors',
          className
        )}
      >
        <Search className="w-4 h-4 shrink-0 text-text-muted" />
        <span className="text-sm truncate">{placeholder}</span>
      </button>
    );
  }

  return (
    <div
      onClick={onClick}
      className={cn(
        'relative flex items-center w-full rounded-2xl bg-[#1B1B1B] border border-white/10 focus-within:border-gold transition-colors h-12 px-4 gap-3',
        className
      )}
    >
      <Search className="w-4 h-4 shrink-0 text-text-muted" />
      <input
        type="text"
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm text-white placeholder:text-text-muted outline-none"
      />
    </div>
  );
}

/* ─── Category Card (Visual Artwork Tile for Explore) ─── */
export function CategoryCard({
  name,
  image,
  to,
  onClick,
}: {
  name: string;
  image: string;
  to?: string;
  onClick?: () => void;
}) {
  const content = (
    <div className="group relative aspect-[4/3] rounded-2xl overflow-hidden bg-[#111111] border border-white/10 hover:border-gold/50 transition-all">
      <img
        src={image}
        alt={name}
        onError={imageFallback}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        loading="lazy"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
      <span className="absolute bottom-2.5 left-3 right-3 text-xs sm:text-sm font-bold text-white truncate">
        {name}
      </span>
    </div>
  );

  if (to) {
    return <Link to={to}>{content}</Link>;
  }
  return (
    <button type="button" onClick={onClick} className="w-full text-left">
      {content}
    </button>
  );
}

/* ─── Format Duration Helper ─── */
export function formatSetDuration(seconds?: number): string {
  if (!seconds) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/* ─── SetCard (Horizontal row or Featured card matching Screen 4/6/9) ─── */
export function SetCard({
  set,
  onPlay,
  isCurrent,
  isPlaying,
  variant = 'row',
}: {
  set: {
    id: string;
    title: string;
    dj?: string;
    djId?: string;
    djUsername?: string;
    djVerified?: boolean;
    djTier?: string;
    cover?: string;
    coverImage?: string;
    duration?: number;
    plays?: number;
    genre?: string;
    isExclusive?: boolean;
    slug?: string;
  };
  onPlay: () => void;
  isCurrent?: boolean;
  isPlaying?: boolean;
  variant?: 'row' | 'featured';
}) {
  const playing = !!isCurrent && !!isPlaying;
  const coverUrl = set.cover || set.coverImage || '/mix-placeholder.jpg';
  const djName = set.dj || 'DJ';

  if (variant === 'featured') {
    return (
      <div
        onClick={onPlay}
        className="group relative rounded-2xl bg-[#111111] border border-white/10 hover:border-gold/40 p-2.5 transition-all cursor-pointer"
      >
        <div className="relative aspect-square rounded-xl overflow-hidden bg-black">
          <img
            src={coverUrl}
            alt={set.title}
            onError={imageFallback}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            aria-label={playing ? 'Pause set' : 'Play set'}
            className="absolute bottom-2.5 right-2.5 w-9 h-9 rounded-full bg-gold text-black flex items-center justify-center shadow-lg active:scale-95 transition-transform"
          >
            {playing ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>
        <div className="mt-2.5 min-w-0">
          <Link
            to={getMixUrl(set as any)}
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'text-sm font-bold truncate block transition-colors',
              isCurrent ? 'text-gold' : 'text-white group-hover:text-gold'
            )}
          >
            {set.title}
          </Link>
          <p className="text-xs text-text-muted truncate mt-0.5">{djName}</p>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onPlay}
      className={cn(
        'group flex items-center gap-3.5 p-3 rounded-2xl transition-all cursor-pointer border',
        isCurrent
          ? 'bg-gold/[0.08] border-gold/40'
          : 'bg-[#111111] hover:bg-[#1B1B1B] border-white/[0.08]'
      )}
    >
      <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 bg-black">
        <img
          src={coverUrl}
          alt={set.title}
          onError={imageFallback}
          className="w-full h-full object-cover"
          loading="lazy"
        />
        {set.isExclusive && (
          <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
            <Lock className="w-4 h-4 text-gold" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <Link
          to={getMixUrl(set as any)}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'text-sm sm:text-[0.9375rem] font-bold truncate block transition-colors',
            isCurrent ? 'text-gold' : 'text-white hover:text-gold'
          )}
        >
          {set.title}
        </Link>
        <p className="text-xs text-text-muted truncate mt-1 flex items-center gap-1.5">
          <span>{djName}</span>
          {set.djVerified && (
            <VerifiedBadge dj={{ verified: true, subscriptionTier: set.djTier }} size={13} />
          )}
          {set.duration ? <span>· {formatSetDuration(set.duration)}</span> : null}
          {typeof set.plays === 'number' ? (
            <span>· {formatCompactNumber(set.plays)} plays</span>
          ) : null}
        </p>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
        aria-label={playing ? 'Pause set' : 'Play set'}
        className="w-9 h-9 rounded-full bg-gold text-black flex items-center justify-center shrink-0 active:scale-95 transition-transform"
      >
        {playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>
    </div>
  );
}

/* ─── DJCard (Circular Avatar or Horizontal Row with Book button) ─── */
export function DJCard({
  dj,
  variant = 'avatar',
}: {
  dj: any;
  variant?: 'avatar' | 'row';
}) {
  const djIdentifier = dj.user?.username || dj.username || dj.id || '';
  const stageName = dj.stageName || dj.name || 'DJ';
  const genres = Array.isArray(dj.genres) ? dj.genres : [];
  const location = [dj.community, dj.city].filter(Boolean).join(', ') || 'Freetown';

  if (variant === 'row') {
    return (
      <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#111111] border border-white/[0.08] hover:border-white/15 transition-all">
        <Link to={`/dj/${djIdentifier}`} className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative w-12 h-12 rounded-full overflow-hidden border border-gold/50 shrink-0 bg-[#1B1B1B]">
            <img
              src={getAvatarImageUrl(dj.avatar)}
              alt={stageName}
              onError={imageFallback}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-white truncate">{stageName}</span>
              {dj.verified && <VerifiedBadge dj={dj} size={14} />}
            </div>
            <p className="text-xs text-text-muted truncate mt-0.5">{location}</p>
            {genres.length > 0 && (
              <p className="text-[0.6875rem] text-text-muted truncate mt-0.5">
                {genres.slice(0, 3).join(' · ')}
              </p>
            )}
          </div>
        </Link>
        <Link
          to={`/booking?dj=${encodeURIComponent(dj.id)}`}
          className="shrink-0 rounded-full bg-gold text-black font-bold text-xs px-4 py-1.5 hover:brightness-105 active:scale-95 transition-all"
        >
          Book
        </Link>
      </div>
    );
  }

  return (
    <Link
      to={`/dj/${djIdentifier}`}
      className="flex flex-col items-center gap-2 group min-w-0"
    >
      <div
        className={cn(
          'relative w-20 h-20 sm:w-24 sm:h-24 rounded-full p-[2px] transition-transform duration-300 group-hover:scale-105',
          dj.verified ? 'border-2 border-gold' : 'border border-white/15'
        )}
      >
        <img
          src={getAvatarImageUrl(dj.avatar)}
          alt={stageName}
          onError={imageFallback}
          className="w-full h-full rounded-full object-cover bg-[#1B1B1B]"
          loading="lazy"
        />
        {dj.verified && (
          <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-gold text-black flex items-center justify-center shadow">
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
        )}
      </div>
      <div className="text-center min-w-0 w-full">
        <p className="text-xs font-bold text-white group-hover:text-gold transition-colors truncate">
          {stageName}
        </p>
        {genres[0] && (
          <p className="text-[0.6875rem] text-text-muted truncate mt-0.5">{genres[0]}</p>
        )}
      </div>
    </Link>
  );
}

/* ─── EmptyState ─── */
export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
}: {
  icon?: React.ElementType;
  title: string;
  description?: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#111111] p-8 text-center max-w-md mx-auto my-6">
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-gold/10 text-gold flex items-center justify-center mx-auto mb-3">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <h3 className="text-base font-bold text-white">{title}</h3>
      {description && <p className="text-xs text-text-muted mt-1">{description}</p>}
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-4 inline-flex items-center justify-center rounded-full bg-gold text-black font-bold text-xs px-5 py-2.5"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && !actionTo && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center rounded-full bg-gold text-black font-bold text-xs px-5 py-2.5"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
