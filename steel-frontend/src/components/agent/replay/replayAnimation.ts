/** Scale every CSS animation/transition inside the replay viewport with the playback rate.
 *  Replay re-renders recorded states, so entrance/fade animations must run at N× to look
 *  like the recording instead of always playing at wall-clock speed. */
export function applyReplayPlaybackRate(root: Element, rate: number): number {
  let count = 0;
  for (const animation of root.getAnimations({ subtree: true })) {
    animation.playbackRate = rate;
    count += 1;
  }
  return count;
}
