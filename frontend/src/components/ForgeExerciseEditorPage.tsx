import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import PageLoad from '../loading/PageLoad';
import { libraryPage } from '../loading/pages';
import { usePageData } from '../loading/usePageData';
import ExerciseFormSheet from './forge/ExerciseFormSheet';

/** Deep-link route for creating or editing an exercise; the form itself is the shared sheet. */
export default function ForgeExerciseEditorPage() {
  const { exerciseId } = useParams<{ exerciseId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = searchParams.get('returnTo') || '/forge/exercises';
  const page = usePageData(libraryPage);
  // The sheet covers the page, so there is nothing to keep a place for.
  if (!page.data) return page.error ? <PageLoad id="exercise-form" data={undefined} error={page.error} onRetry={page.retry} cards={[]}>{() => null}</PageLoad> : null;
  const library = page.data.exercises;
  const exercise = exerciseId && exerciseId !== 'new' ? library.find((item) => item.id === exerciseId) ?? null : null;
  if (exerciseId && exerciseId !== 'new' && !exercise) return <div className="card-forge p-6 text-center text-[13px]" style={{ color: 'rgba(242,236,226,0.5)' }}>Übung nicht gefunden.</div>;

  return <ExerciseFormSheet
    exercise={exercise}
    library={library}
    onClose={() => navigate(returnTo, { replace: true })}
    onSaved={(saved) => navigate(`/forge/exercises/${saved.id}/history`, { replace: true })}
    onUseExisting={(existing) => navigate(`/forge/exercises/${existing.id}/history`, { replace: true })}
  />;
}
