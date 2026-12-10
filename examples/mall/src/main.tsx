import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../../../packages/maplibre/markers.css';
import { App } from './App.js';
import './styles.css';

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');
const params = new URLSearchParams(globalThis.location.search);

if (params.has('harness')) {
  // Deterministic scene harness for the visual tests. No React, no panel.
  const { mountHarness } = await import('./harness/index.js');
  await mountHarness(container, params);
} else {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
