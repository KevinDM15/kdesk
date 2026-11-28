import { Composition } from "remotion";
import { Header, DURATION } from "./Header";

export const Root = () => (
  <Composition id="Header" component={Header} durationInFrames={DURATION} fps={30} width={1200} height={675} />
);
