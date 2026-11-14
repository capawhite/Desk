import { LibraryPreview } from "../home/LibraryPreview";

export function LibraryPage() {
  return (
    <div className="page home-landing">
      <header className="dash-hero">
        <p className="home-eyebrow">Learn</p>
        <h1>Courses</h1>
        <p className="home-lead">
          PDF and video lessons with a live board. Save any position as a flashcard while you study.
        </p>
      </header>
      <LibraryPreview limit={24} showBrowseLink={false} />
    </div>
  );
}
