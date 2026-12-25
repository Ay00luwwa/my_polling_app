import { notFound } from "next/navigation";
import SurveyVoting from "../../../components/SurveyVoting";

export const metadata = { title: "Vote and view results" };

export default async function SurveyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) notFound();

  return <SurveyVoting key={id} id={id} />;
}
