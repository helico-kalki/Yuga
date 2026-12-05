export function toast(message: string, tone: 'default' | 'error' = 'default') {
  window.dispatchEvent(new CustomEvent('yuga:toast', { detail: { message, tone } }));
}
