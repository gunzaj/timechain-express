import { get } from 'svelte/store';
import { mount } from 'svelte';
import App from './App.svelte';
import OfflineNotice from './components/OfflineNotice.svelte';
import { settings } from './lib/store';
import { applyTheme } from './lib/theme';
import './app.css';

applyTheme(get(settings).theme);

const target = document.getElementById('app');
if (target) {
  mount(OfflineNotice, { target });
  mount(App, { target });
}

if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  const worker = new URL('./sw.js', document.baseURI);
  void navigator.serviceWorker.register(worker, { updateViaCache: 'none' }).catch((error) => {
    console.warn('Offline shell unavailable', error);
  });
}
