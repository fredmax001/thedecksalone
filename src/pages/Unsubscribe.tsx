import { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MailX, CheckCircle2, AlertCircle, Loader2, RotateCcw, Settings, ArrowLeft } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import SEOHead from '@/components/SEOHead';
import api from '@/lib/api';
import { getApiErrorMessage } from '@/lib/apiErrors';
import { useAuthStore } from '@/stores/authStore';

type UnsubscribeState = 'loading' | 'unsubscribed' | 'resubscribed' | 'error';

export default function Unsubscribe() {
  const [searchParams] = useSearchParams();
  const token = (searchParams.get('token') || '').trim();
  const { isAuthenticated, user } = useAuthStore();

  const [status, setStatus] = useState<UnsubscribeState>(token ? 'loading' : 'error');
  const [emailMasked, setEmailMasked] = useState<string>('');
  const [scope, setScope] = useState<'all' | 'marketing'>('all');
  const [message, setMessage] = useState<string>(
    token ? '' : 'This unsubscribe link is missing a valid token.'
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const didRun = useRef(false);

  useEffect(() => {
    if (!token || didRun.current) return;
    didRun.current = true;

    let active = true;
    (async () => {
      try {
        const res = await api.post('/users/unsubscribe', { token, scope: 'all' });
        if (!active) return;
        if (res.data?.success) {
          setEmailMasked(res.data?.data?.emailMasked || '');
          setScope(res.data?.data?.scope || 'all');
          setMessage(
            res.data?.message ||
              'You have been unsubscribed from non-essential Deck Salone emails.'
          );
          setStatus('unsubscribed');
        } else {
          setMessage(res.data?.error || 'This unsubscribe link is invalid or expired.');
          setStatus('error');
        }
      } catch (err: any) {
        if (!active) return;
        setMessage(getApiErrorMessage(err, 'This unsubscribe link is invalid or expired.'));
        setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [token]);

  const handleResubscribe = async () => {
    if (!token) return;
    setIsUpdating(true);
    try {
      const res = await api.post('/users/resubscribe', { token });
      if (res.data?.success) {
        setStatus('resubscribed');
        setMessage(res.data?.message || 'You have been re-subscribed to Deck Salone emails.');
      } else {
        setMessage(res.data?.error || 'Could not re-subscribe right now.');
        setStatus('error');
      }
    } catch (err: any) {
      setMessage(getApiErrorMessage(err, 'Could not re-subscribe right now.'));
      setStatus('error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUnsubscribeAgain = async (nextScope: 'all' | 'marketing') => {
    if (!token) return;
    setIsUpdating(true);
    try {
      const res = await api.post('/users/unsubscribe', { token, scope: nextScope });
      if (res.data?.success) {
        setScope(nextScope);
        setStatus('unsubscribed');
        setMessage(
          res.data?.message ||
            (nextScope === 'marketing'
              ? 'You have been unsubscribed from marketing emails.'
              : 'You have been unsubscribed from non-essential Deck Salone emails.')
        );
      }
    } catch (err: any) {
      setMessage(getApiErrorMessage(err, 'Could not update your email preferences.'));
      setStatus('error');
    } finally {
      setIsUpdating(false);
    }
  };

  const settingsPath =
    isAuthenticated && user?.role && user.role !== 'USER'
      ? '/dashboard/settings'
      : '/user/settings';

  return (
    <div className="min-h-dvh bg-black text-text-primary flex items-center justify-center px-4 py-12">
      <SEOHead
        title="Email Preferences — Unsubscribe"
        description="Manage your Deck Salone email subscription preferences."
        noIndex
      />
      <Card className="w-full max-w-md bg-black-surface border-dark-gray">
        <CardContent className="p-8 text-center space-y-6">
          <div className="mx-auto w-14 h-14 rounded-full bg-gold/10 border border-gold/30 flex items-center justify-center">
            {status === 'loading' && <Loader2 className="w-7 h-7 text-gold animate-spin" />}
            {status === 'unsubscribed' && <MailX className="w-7 h-7 text-gold" />}
            {status === 'resubscribed' && <CheckCircle2 className="w-7 h-7 text-green-400" />}
            {status === 'error' && <AlertCircle className="w-7 h-7 text-red" />}
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold text-text-primary">
              {status === 'loading' && 'Updating your email preferences…'}
              {status === 'unsubscribed' && 'You’re Unsubscribed'}
              {status === 'resubscribed' && 'You’re Re-subscribed'}
              {status === 'error' && 'Invalid Unsubscribe Link'}
            </h1>
            {emailMasked && (
              <p className="text-xs font-mono text-text-muted">{emailMasked}</p>
            )}
            <p className="text-sm text-text-secondary leading-relaxed">{message}</p>
          </div>

          {status === 'unsubscribed' && (
            <div className="space-y-3 pt-2">
              <p className="text-xs text-text-muted">
                Essential security alerts, password resets, and purchased event tickets will still be delivered when needed.
              </p>
              <div className="flex flex-col gap-2">
                {scope === 'all' && (
                  <Button
                    variant="outline"
                    className="w-full border-dark-gray text-text-primary hover:bg-white/5"
                    onClick={handleResubscribe}
                    disabled={isUpdating}
                  >
                    {isUpdating ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <RotateCcw className="w-4 h-4 mr-2" />
                    )}
                    Unsubscribed by mistake? Re-subscribe
                  </Button>
                )}
                <Button asChild className="w-full bg-gold text-black hover:bg-gold/90 font-semibold">
                  <Link to={isAuthenticated ? settingsPath : '/login'}>
                    <Settings className="w-4 h-4 mr-2" />
                    {isAuthenticated ? 'Manage Notification Settings' : 'Sign In to Manage Preferences'}
                  </Link>
                </Button>
              </div>
            </div>
          )}

          {status === 'resubscribed' && (
            <div className="flex flex-col gap-2 pt-2">
              <Button
                variant="outline"
                className="w-full border-dark-gray text-text-secondary hover:bg-white/5"
                onClick={() => handleUnsubscribeAgain('all')}
                disabled={isUpdating}
              >
                {isUpdating ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <MailX className="w-4 h-4 mr-2" />
                )}
                Unsubscribe Again
              </Button>
              <Button asChild className="w-full bg-gold text-black hover:bg-gold/90 font-semibold">
                <Link to={isAuthenticated ? settingsPath : '/'}>
                  {isAuthenticated ? 'Go to Notification Settings' : 'Back to Deck Salone'}
                </Link>
              </Button>
            </div>
          )}

          {status === 'error' && (
            <div className="flex flex-col gap-2 pt-2">
              <Button asChild className="w-full bg-gold text-black hover:bg-gold/90 font-semibold">
                <Link to={isAuthenticated ? settingsPath : '/login'}>
                  <Settings className="w-4 h-4 mr-2" />
                  {isAuthenticated ? 'Manage Notification Settings' : 'Sign In to Manage Preferences'}
                </Link>
              </Button>
            </div>
          )}

          <div className="pt-2 border-t border-dark-gray">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-gold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Deck Salone
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
