import { configureTelemetry } from './telemetry/setup.js';

// Carga Express, pg y los módulos de aplicación después de registrar los proveedores.
configureTelemetry();
await import('./server.js');
