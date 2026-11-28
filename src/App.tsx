import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkspaceShell } from './components/WorkspaceShell';
import { TravelProvider, useTravel } from './context/TravelContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { BookingAssistantPage } from './pages/BookingAssistantPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpenseSplitterPage } from './pages/ExpenseSplitterPage';
import { LandingPage } from './pages/LandingPage';
import { MyTripsPage } from './pages/MyTripsPage';
import { OfflineGuidePage } from './pages/OfflineGuidePage';
import { ProfileSettingsPage } from './pages/ProfileSettingsPage';
import { SafetyCenterPage } from './pages/SafetyCenterPage';
import { SmartBudgetPage } from './pages/SmartBudgetPage';
import { TouristChatbotPage } from './pages/TouristChatbotPage';
import { TouristGuidePage } from './pages/TouristGuidePage';
import { TravelMatchingPage } from './pages/TravelMatchingPage';
import { TripPlannerPage } from './pages/TripPlannerPage';

function AppRouter() {
  const { activeRoute } = useTravel();

  if (activeRoute === 'landing') {
    return <LandingPage />;
  }
  if (activeRoute === 'auth') {
    return <AuthPage />;
  }

  return (
    <WorkspaceShell>
      {activeRoute === 'dashboard' && <DashboardPage />}
      {activeRoute === 'planner' && <TripPlannerPage />}
      {activeRoute === 'budget' && <SmartBudgetPage />}
      {activeRoute === 'splitter' && <ExpenseSplitterPage />}
      {activeRoute === 'matching' && <TravelMatchingPage />}
      {activeRoute === 'booking' && <BookingAssistantPage />}
      {activeRoute === 'chat' && <TouristChatbotPage />}
      {activeRoute === 'guide' && <TouristGuidePage />}
      {activeRoute === 'safety' && <SafetyCenterPage />}
      {activeRoute === 'offline' && <OfflineGuidePage />}
      {activeRoute === 'trips' && <MyTripsPage />}
      {activeRoute === 'profile' && <ProfileSettingsPage />}
      {activeRoute === 'admin' && <AdminDashboardPage />}
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TravelProvider>
        <AppRouter />
      </TravelProvider>
    </ErrorBoundary>
  );
}
