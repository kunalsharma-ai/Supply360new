import { Suspense } from 'react';
import { SurveyQuestionsView } from '@/components/questions/survey-questions-view';

export default function Page() {
  return (
    <Suspense>
      <SurveyQuestionsView />
    </Suspense>
  );
}
