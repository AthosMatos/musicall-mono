import * as ScreenOrientation from "expo-screen-orientation";
import { useCallback, useEffect } from "react";

/**
 * The app is portrait-only; the neck screens (tab builder, chord finder) can
 * flip to landscape to show 12 frets. Returns a toggle, and puts the app back
 * in portrait when the screen closes.
 */
export function useRotateToggle(): () => void {
  useEffect(() => {
    return () => {
      void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    };
  }, []);

  return useCallback(() => {
    void (async () => {
      try {
        const current = await ScreenOrientation.getOrientationAsync();
        const landscape =
          current === ScreenOrientation.Orientation.LANDSCAPE_LEFT ||
          current === ScreenOrientation.Orientation.LANDSCAPE_RIGHT;
        await ScreenOrientation.lockAsync(
          landscape ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE
        );
      } catch {
        // Rotation is a nicety; ignore devices that refuse it.
      }
    })();
  }, []);
}
