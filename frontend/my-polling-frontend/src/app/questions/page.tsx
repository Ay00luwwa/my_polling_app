import QuestionList from "../../components/QuestionList"

export default function QuestionsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Published surveys</h1>
      <QuestionList />
    </div>
  );
}
