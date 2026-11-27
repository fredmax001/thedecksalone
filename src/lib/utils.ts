import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { getMediaUrl } from './api';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function imageFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const target = e.currentTarget;
  target.onerror = null;
  target.src = getMediaUrl('/default-avatar.jpg');
}

export function mixImageFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const target = e.currentTarget;
  target.onerror = null;
  target.src = getMediaUrl('/mix-placeholder.jpg');
}

export function eventImageFallback(e: React.SyntheticEvent<HTMLImageElement>) {
  const target = e.currentTarget;
  target.onerror = null;
  target.src = getMediaUrl('/og-banner.png');
}

export function getAvatarUrl(url?: string | null, width = 200): string {
  if (!url || typeof url !== 'string' || url.trim() === '' || url === '/placeholder.jpg' || url === 'null' || url === 'undefined') {
    return getMediaUrl('/default-avatar.jpg');
  }
  return getMediaUrl(url, width) || getMediaUrl('/default-avatar.jpg');
}

export function getAvatarImageUrl(url?: string | null, width = 200): string {
  return getAvatarUrl(url, width);
}

export function stripEmojis(str?: string | null): string {
  if (!str) return '';
  return str
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2300}-\u{23FF}\u{200D}\u{FE0F}\u{FE0E}\u{2B50}\u{2B55}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

