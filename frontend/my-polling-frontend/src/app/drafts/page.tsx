import DraftList from "../../components/DraftList";

export const metadata = { title: "Drafts" };

export default function DraftsPage() {
  return (
    <div className="browse-layout">
      <h1 className="page-title">Drafts</h1>
      <DraftList />
    </div>
  );
}
