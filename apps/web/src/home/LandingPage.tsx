import { Capabilities } from "./Capabilities";
import { HomeFooter } from "./Footer";
import { Hero } from "./Hero";
import { LibraryPreview } from "./LibraryPreview";
import { ReturningStrip } from "./ReturningStrip";
import { SamplePath } from "./SamplePath";
import { ThreeWaysIn } from "./ThreeWaysIn";

export function LandingPage() {
  return (
    <div className="page home-landing">
      <ReturningStrip />
      <Hero />
      <ThreeWaysIn />
      <Capabilities />
      <LibraryPreview limit={6} />
      <SamplePath />
      <HomeFooter />
    </div>
  );
}
