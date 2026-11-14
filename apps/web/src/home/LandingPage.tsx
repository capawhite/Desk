import { HomeFooter } from "./Footer";
import { Hero } from "./Hero";
import { LibraryPreview } from "./LibraryPreview";
import { PracticeBridge } from "./PracticeBridge";
import { ReturningStrip } from "./ReturningStrip";
import { ThreeWaysIn } from "./ThreeWaysIn";

export function LandingPage() {
  return (
    <div className="page home-landing">
      <ReturningStrip />
      <Hero />
      <ThreeWaysIn />
      <PracticeBridge />
      <LibraryPreview tease limit={4} />
      <HomeFooter />
    </div>
  );
}
