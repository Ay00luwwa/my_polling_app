import SurveyCreator from "../components/SurveyCreator";

export default function Home() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Create a survey</h1>
      <SurveyCreator />
    </div>
  );
}
