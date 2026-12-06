import { useCallback, useEffect, useState } from 'react';
import { getPref, setPref } from '../lib/storage';
import { MAIL_KEY, type YugaDraft } from '../yuga/types';
import { seedMailbox } from './model';
import { MAILBOX_KEY, type Mailbox } from './types';

const CHANGE_EVENT = 'yuga:mail-changed';

/**
 * Mailbox state on top of the workspace prefs store. The first load seeds a
 * local inbox and adopts drafts written by the old, form-only mail view.
 */
export function useMailbox() {
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await getPref<Mailbox | null>(MAILBOX_KEY, null);
      if (cancelled) return;
      if (stored && Array.isArray(stored.messages)) {
        setMailbox(stored);
        return;
      }
      const legacy = await getPref<YugaDraft[]>(MAIL_KEY, []);
      const seeded = seedMailbox(Array.isArray(legacy) ? legacy : []);
      if (cancelled) return;
      await setPref(MAILBOX_KEY, seeded);
      setMailbox(seeded);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const reload = () => {
      void getPref<Mailbox | null>(MAILBOX_KEY, null).then((stored) => {
        if (stored) setMailbox(stored);
      });
    };
    window.addEventListener(CHANGE_EVENT, reload);
    return () => window.removeEventListener(CHANGE_EVENT, reload);
  }, []);

  const update = useCallback((next: (current: Mailbox) => Mailbox) => {
    setMailbox((current) => {
      if (!current) return current;
      const resolved = next(current);
      void setPref(MAILBOX_KEY, resolved).then(() => {
        window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
      });
      return resolved;
    });
  }, []);

  return { mailbox, update };
}
