import { BoardPromise } from "./BoardPromise";
import { FinalInvite } from "./FinalInvite";
import { HomeFooter } from "./Footer";
import { Hero } from "./Hero";
import { HowYouTrain } from "./HowYouTrain";
import { IllescasCred } from "./IllescasCred";
import { LibraryPreview } from "./LibraryPreview";
import { PracticeBridge } from "./PracticeBridge";
import { ReturningStrip } from "./ReturningStrip";

export function LandingPage() {
  return (
    <div className="page home-landing">
      <ReturningStrip />
      <Hero />
      <LibraryPreview tease limit={4} showBrowseLink />
      <BoardPromise />
      <HowYouTrain />
      <PracticeBridge />
      <IllescasCred />
      <FinalInvite />
      <HomeFooter />
    </div>
  );
}
