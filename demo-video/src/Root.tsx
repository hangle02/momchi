import { Composition } from "remotion";
import { FPS } from "./beats";
import { GALLERY_FRAMES, KineticGallery } from "./components/kinetic";
import { Main } from "./Main";
import { TOTAL_FRAMES } from "./timeline";

export function Root() {
  return (
    <>
      <Composition id="MomchiDemo" component={Main} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1920} height={1080} />
      <Composition id="KineticGallery" component={KineticGallery} durationInFrames={GALLERY_FRAMES} fps={FPS} width={1920} height={1080} />
    </>
  );
}
