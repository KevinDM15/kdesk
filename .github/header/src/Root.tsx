import { Composition } from "remotion";
import { Header, DURATION } from "./Header";
import { W, H } from "./theme";

export const Root = () => (
  <Composition id="Header" component={Header} durationInFrames={DURATION} fps={30} width={W} height={H} />
);
