import { DashboardShell } from './components/DashboardShell';
import { TelemetryProvider, type TelemetryProviderProps } from './context/TelemetryContext';

export interface AppProps {
  readonly providerProps?: Omit<TelemetryProviderProps, 'children'>;
}

export function App({ providerProps }: AppProps = {}) {
  return (
    <TelemetryProvider {...providerProps}>
      <DashboardShell />
    </TelemetryProvider>
  );
}

export default App;
