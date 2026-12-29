import SurveyCreator from "../components/SurveyCreator";
import { isDraftId } from "../lib/drafts";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string | string[] }>;
}) {
  const { draft } = await searchParams;
  const draftId = typeof draft === "string" && isDraftId(draft) ? draft : undefined;
  return (
    <>
      <h1 className="page-title">Create a survey</h1>
      <SurveyCreator key={draftId ?? "new"} requestedDraftId={draftId} />
    </>
  );
}
