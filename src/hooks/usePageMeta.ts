import { useEffect } from 'react';
import { formatPageTitle } from '@/components/SEOHead';
import { buildPublicUrl, ensurePublicShareUrl } from '@/lib/publicUrl';

export function usePageMeta(title: string, description: string, image?: string, url?: string) {
  useEffect(() => {
    const formattedTitle = formatPageTitle(title);
    document.title = formattedTitle;

    const setMeta = (selector: string, attr: string, value?: string) => {
      if (!value) return;
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        document.head.appendChild(el);
      }
      el.setAttribute(attr, value);
    };

    const setProp = (prop: string, value?: string) => {
      setMeta(`meta[property="${prop}"]`, 'property', prop);
      setMeta(`meta[property="${prop}"]`, 'content', value);
    };

    setMeta('meta[name="description"]', 'name', description);
    setProp('og:title', formattedTitle);
    setProp('og:description', description);
    setProp('og:image', image);
    setProp('og:url', url);
    setMeta('meta[name="twitter:title"]', 'name', formattedTitle);
    setMeta('meta[name="twitter:description"]', 'name', description);
    setMeta('meta[name="twitter:image"]', 'name', image);

    // Update canonical link tag using public canonical origin
    const canonical = url
      ? ensurePublicShareUrl(url)
      : (typeof window !== 'undefined' ? buildPublicUrl(window.location.pathname.replace(/\/$/, '') || '/') : '');
    if (canonical) {
      let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.setAttribute('rel', 'canonical');
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.setAttribute('href', canonical);
    }
  }, [title, description, image, url]);
}
