import { useEffect, useState } from 'react';

interface Item {
  id: number;
  message: string;
  tone: 'default' | 'error';
}

export function ToastHost() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const onToast = (e: Event) => {
      const detail = (e as CustomEvent<{ message: string; tone: 'default' | 'error' }>).detail;
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-2), { id, ...detail }]);
      setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 2600);
    };
    window.addEventListener('yuga:toast', onToast);
    return () => window.removeEventListener('yuga:toast', onToast);
  }, []);

  return (
    <div className="toast-host" aria-live="polite">
      {items.map((item) => (
        <div className={`toast ${item.tone === 'error' ? 'error' : ''}`} key={item.id}>
          {item.message}
        </div>
      ))}
    </div>
  );
}
