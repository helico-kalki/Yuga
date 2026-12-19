import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/geist';
import '@fontsource-variable/martian-mono';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles/global.css';
import './styles/doc.css';
import './styles/pics.css';
import './styles/vid.css';
import './styles/map.css';
import './styles/form.css';
import './styles/yuga.css';
import './styles/database.css';
import './styles/dock.css';
import './styles/code.css';
import './styles/terminal.css';
import './styles/ai.css';
import './styles/desk.css';
import './styles/settings.css';
import './styles/theme.css';
import './styles/mobile.css';
import { App } from './App';
import { initSettings } from './lib/settings';

initSettings();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
