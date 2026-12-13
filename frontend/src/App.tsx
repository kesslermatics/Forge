import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import LoginForm from './components/LoginForm';
import RegisterForm from './components/RegisterForm';
import AppLayout from './components/AppLayout';
import Dashboard from './components/Dashboard';
import ChatPage from './components/ChatPage';
import NutritionPage from './components/NutritionPage';
import SettingsPage from './components/SettingsPage';
import ForgePlanPage from './components/ForgePlanPage';
import ForgeTrainingDayPage from './components/ForgeTrainingDayPage';
import ForgeExerciseLibraryPage from './components/ForgeExerciseLibraryPage';
import ForgeExerciseEditorPage from './components/ForgeExerciseEditorPage';
import ForgeMachineProfilesPage from './components/ForgeMachineProfilesPage';
import ForgeHistoryPage from './components/ForgeHistoryPage';
import ForgeSessionPage from './components/ForgeSessionPage';
import ForgeExerciseHistoryPage from './components/ForgeExerciseHistoryPage';
import ForgeProgressPhotosPage from './components/ForgeProgressPhotosPage';
import PreviewShowcase from './preview/PreviewShowcase';
import RecapPreview from './preview/RecapPreview';
import SessionPreview from './preview/SessionPreview';
import HomePreview from './preview/HomePreview';
import PlanPreview from './preview/PlanPreview';
import RagnarokPreview from './preview/RagnarokPreview';
import RanksPreview from './preview/RanksPreview';
import RagnarokPage from './components/ragnarok/RagnarokPage';
import TrackDayPage from './components/track/TrackDayPage';
import TrackSlotPage from './components/track/TrackSlotPage';
import FoodDetailPage from './components/track/FoodDetailPage';
import { isAuthenticated } from './api/api';

// The installed app opens at "/": with a stored token that goes straight to the app, not to the login.
const GuestOnly = ({ children }: { children: React.ReactElement }) => isAuthenticated() ? <Navigate to="/dashboard" replace /> : children;

function App() {
  return <BrowserRouter><Routes>
    <Route path="/login" element={<GuestOnly><LoginForm /></GuestOnly>} />
    <Route path="/register" element={<GuestOnly><RegisterForm /></GuestOnly>} />
    <Route path="/preview" element={<PreviewShowcase />} />
    <Route path="/preview/recap" element={<RecapPreview />} />
    <Route path="/preview/session" element={<SessionPreview />} />
    <Route path="/preview/home" element={<HomePreview />} />
    <Route path="/preview/plan" element={<PlanPreview />} />
    <Route path="/preview/ragnarok" element={<RagnarokPreview />} />
    <Route path="/preview/raenge" element={<RanksPreview />} />
    <Route element={<AppLayout />}>
      <Route path="/dashboard" element={<Dashboard />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/nutrition" element={<NutritionPage />} />
      <Route path="/nutrition/track" element={<TrackDayPage />} />
      <Route path="/nutrition/track/:slotId" element={<TrackSlotPage />} />
      <Route path="/nutrition/food/:source/:sourceId" element={<FoodDetailPage />} />
      <Route path="/forge" element={<ForgePlanPage />} />
      <Route path="/forge/days/new" element={<ForgeTrainingDayPage />} />
      <Route path="/forge/days/:planId" element={<ForgeTrainingDayPage />} />
      <Route path="/forge/days/:planId/edit" element={<ForgeTrainingDayPage />} />
      <Route path="/forge/exercises" element={<ForgeExerciseLibraryPage />} />
      <Route path="/forge/exercises/new" element={<ForgeExerciseEditorPage />} />
      <Route path="/forge/exercises/:exerciseId/edit" element={<ForgeExerciseEditorPage />} />
      <Route path="/forge/machine-profiles" element={<ForgeMachineProfilesPage />} />
      <Route path="/forge/history" element={<ForgeHistoryPage />} />
      <Route path="/forge/progress" element={<ForgeProgressPhotosPage />} />
      <Route path="/forge/session/:sessionId" element={<ForgeSessionPage />} />
      <Route path="/forge/exercises/:exerciseId/history" element={<ForgeExerciseHistoryPage />} />
      <Route path="/ragnarok" element={<RagnarokPage />} />
      <Route path="/settings" element={<SettingsPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace />} />
  </Routes></BrowserRouter>;
}

export default App;
