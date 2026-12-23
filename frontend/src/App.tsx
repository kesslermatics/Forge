import { Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import Dashboard from './components/Dashboard';
import { isAuthenticated } from './api/api';
import { lazyPage } from './lazyPage';

// Home comes with the app itself; every other page brings its own code, fetched ahead once Home stands.
const LoginForm = lazyPage(() => import('./components/LoginForm'));
const RegisterForm = lazyPage(() => import('./components/RegisterForm'));
const ChatPage = lazyPage(() => import('./components/ChatPage'), true);
const NutritionPage = lazyPage(() => import('./components/NutritionPage'), true);
const SettingsPage = lazyPage(() => import('./components/SettingsPage'), true);
const ForgePlanPage = lazyPage(() => import('./components/ForgePlanPage'), true);
const ForgeTrainingDayPage = lazyPage(() => import('./components/ForgeTrainingDayPage'), true);
const ForgeExerciseLibraryPage = lazyPage(() => import('./components/ForgeExerciseLibraryPage'), true);
const ForgeExerciseEditorPage = lazyPage(() => import('./components/ForgeExerciseEditorPage'), true);
const ForgeMachineProfilesPage = lazyPage(() => import('./components/ForgeMachineProfilesPage'), true);
const ForgeHistoryPage = lazyPage(() => import('./components/ForgeHistoryPage'), true);
const ForgeSessionPage = lazyPage(() => import('./components/ForgeSessionPage'), true);
const ForgeExerciseHistoryPage = lazyPage(() => import('./components/ForgeExerciseHistoryPage'), true);
const ForgeProgressPhotosPage = lazyPage(() => import('./components/ForgeProgressPhotosPage'), true);
const PreviewShowcase = lazyPage(() => import('./preview/PreviewShowcase'));
const RecapPreview = lazyPage(() => import('./preview/RecapPreview'));
const SessionPreview = lazyPage(() => import('./preview/SessionPreview'));
const HomePreview = lazyPage(() => import('./preview/HomePreview'));
const PlanPreview = lazyPage(() => import('./preview/PlanPreview'));
const RagnarokPreview = lazyPage(() => import('./preview/RagnarokPreview'));
const RanksPreview = lazyPage(() => import('./preview/RanksPreview'));
const RagnarokPage = lazyPage(() => import('./components/ragnarok/RagnarokPage'), true);
const TrackDayPage = lazyPage(() => import('./components/track/TrackDayPage'), true);
const TrackSlotPage = lazyPage(() => import('./components/track/TrackSlotPage'), true);
const FoodDetailPage = lazyPage(() => import('./components/track/FoodDetailPage'), true);

// The installed app opens at "/": with a stored token that goes straight to the app, not to the login.
const GuestOnly = ({ children }: { children: React.ReactElement }) => isAuthenticated() ? <Navigate to="/dashboard" replace /> : children;

function App() {
  return <BrowserRouter><Suspense fallback={<div className="min-h-dvh" style={{ background: '#16130f' }} />}><Routes>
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
  </Routes></Suspense></BrowserRouter>;
}

export default App;
