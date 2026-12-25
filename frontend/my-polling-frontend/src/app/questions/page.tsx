import QuestionList from "../../components/QuestionList"

export default function QuestionsPage() {
  return (
    <div className="browse-layout">
      <h1 className="page-title">Published surveys</h1>
      <QuestionList />
    </div>
  );
}
